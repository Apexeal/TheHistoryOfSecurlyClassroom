import express from 'express';
import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 15 * 1024 * 1024;
const PROXY_TIMEOUT_MS = 15000;

const blockedFiles = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/metadata.json',
  '/.gitignore',
]);

app.use(express.raw({ type: ['application/x-www-form-urlencoded', 'application/json', 'text/plain'], limit: '2mb' }));

app.use((req, res, next) => {
  if (blockedFiles.has(req.path.toLowerCase())) {
    return res.status(404).sendFile(path.join(__dirname, '404.html'));
  }
  next();
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntities(str) {
  return String(str)
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/gi, '&')
    .replace(/&#x26;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isBlockedIpv4(ip) {
  const num = ipv4ToInt(ip);
  if (num === null) return true;
  const ranges = [
    [0x00000000, 0x00ffffff], // 0.0.0.0/8
    [0x0a000000, 0x0affffff], // 10.0.0.0/8
    [0x64400000, 0x647fffff], // 100.64.0.0/10
    [0x7f000000, 0x7fffffff], // 127.0.0.0/8
    [0xa9fe0000, 0xa9feffff], // 169.254.0.0/16
    [0xac100000, 0xac1fffff], // 172.16.0.0/12
    [0xc0000000, 0xc00000ff], // 192.0.0.0/24
    [0xc0000200, 0xc00002ff], // 192.0.2.0/24
    [0xc0a80000, 0xc0a8ffff], // 192.168.0.0/16
    [0xc6120000, 0xc613ffff], // 198.18.0.0/15
    [0xc6336400, 0xc63364ff], // 198.51.100.0/24
    [0xcb007100, 0xcb0071ff], // 203.0.113.0/24
    [0xe0000000, 0xffffffff], // multicast + reserved
  ];
  return ranges.some(([start, end]) => num >= start && num <= end);
}

function isBlockedIp(ip) {
  const normalized = ip.toLowerCase().split('%')[0];
  if (net.isIPv4(normalized)) {
    return isBlockedIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isBlockedIpv4(ipv4);
        }
      }
      return true;
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    if (normalized.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function validateAndResolveTarget(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Embedded URL credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Access to local or internal hosts is blocked.');
  }

  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new Error('Access to private or loopback IP addresses is blocked.');
    }
    return parsed;
  }

  let records;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Could not resolve hostname "${host}".`);
  }

  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for "${host}".`);
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error('Target resolves to a restricted network address.');
    }
  }

  return parsed;
}

function toProxyHref(rawRef, baseUrl) {
  const decoded = decodeHtmlEntities(rawRef).trim();
  if (
    !decoded ||
    decoded.startsWith('#') ||
    decoded.startsWith('/proxy?') ||
    /^(javascript|mailto|tel|data|blob|about):/i.test(decoded)
  ) {
    return rawRef;
  }
  try {
    const resolved = new URL(decoded, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return rawRef;
    }
    return `/proxy?url=${encodeURIComponent(resolved.toString())}`;
  } catch {
    return rawRef;
  }
}

function rewriteCss(css, baseUrl) {
  let out = css.replace(/@import\s+(?:url\()?(["'])([^"']+)\1\)?/gi, (match, quote, ref) => {
    const proxied = toProxyHref(ref, baseUrl);
    return `@import url(${quote}${proxied}${quote})`;
  });

  out = out.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (match, quote, ref) => {
    const trimmed = ref.trim();
    if (!trimmed || trimmed.startsWith('#') || /^(data|blob):/i.test(trimmed)) {
      return match;
    }
    const proxied = toProxyHref(trimmed, baseUrl);
    return `url(${quote}${proxied}${quote})`;
  });

  return out;
}

function buildInjectedClientScript(targetUrl) {
  const safeTarget = JSON.stringify(targetUrl).replace(/</g, '\\u003c');
  return `<script>
(function(){
  var ACTUAL_URL = ${safeTarget};
  function isSpecialOrProxied(ref) {
    var t = ref.trim();
    return !t || t.charAt(0) === "#" || t.indexOf("/proxy?") === 0 || t.indexOf(window.location.origin + "/proxy?") === 0 || /^(javascript|mailto|tel|data|blob|about):/i.test(t);
  }
  function toProxy(ref) {
    if (!ref || typeof ref !== "string") return ref;
    if (isSpecialOrProxied(ref)) return ref;
    try {
      var resolved = new URL(ref.trim(), ACTUAL_URL);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return ref;
      return "/proxy?url=" + encodeURIComponent(resolved.toString());
    } catch (e) {
      return ref;
    }
  }
  function unwrapProxy(urlStr) {
    try {
      var u = new URL(urlStr, window.location.origin);
      if (u.pathname === "/proxy" && u.searchParams.has("url")) {
        return u.searchParams.get("url");
      }
    } catch (e) {}
    return urlStr;
  }
  function notifyParent() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: "cherri-proxy-nav",
          url: ACTUAL_URL,
          title: document.title || ACTUAL_URL
        }, window.location.origin);
      }
    } catch (e) {}
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", notifyParent);
  } else {
    notifyParent();
  }
  window.addEventListener("load", notifyParent);

  // Guard SPA history.pushState / replaceState so location stays on /proxy?url=...
  ["pushState", "replaceState"].forEach(function(fn) {
    var orig = history[fn];
    if (typeof orig !== "function") return;
    history[fn] = function(state, title, url) {
      if (typeof url === "string" && url.length > 0) {
        try {
          var nextActual = url.indexOf("/proxy?") === 0 ? unwrapProxy(url) : new URL(url, ACTUAL_URL).toString();
          ACTUAL_URL = nextActual;
          url = "/proxy?url=" + encodeURIComponent(nextActual);
          notifyParent();
        } catch (e) {}
      }
      return orig.call(history, state, title, url);
    };
  });

  // Intercept setAttribute for URL-bearing attributes
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    if (typeof name === "string" && typeof value === "string") {
      var lower = name.toLowerCase();
      if ((lower === "src" || lower === "href" || lower === "action" || lower === "poster" || lower === "data-src") && !isSpecialOrProxied(value)) {
        value = toProxy(value);
      }
    }
    return origSetAttr.call(this, name, value);
  };

  // Intercept direct DOM property setters (.src / .href) for dynamic elements
  function wrapProp(Proto, prop) {
    var desc = Object.getOwnPropertyDescriptor(Proto, prop);
    if (!desc || !desc.set || !desc.get) return;
    Object.defineProperty(Proto, prop, {
      configurable: true,
      enumerable: desc.enumerable,
      get: function() { return desc.get.call(this); },
      set: function(val) {
        if (typeof val === "string" && !isSpecialOrProxied(val)) {
          val = toProxy(val);
        }
        return desc.set.call(this, val);
      }
    });
  }
  if (window.HTMLImageElement) wrapProp(HTMLImageElement.prototype, "src");
  if (window.HTMLScriptElement) wrapProp(HTMLScriptElement.prototype, "src");
  if (window.HTMLIFrameElement) wrapProp(HTMLIFrameElement.prototype, "src");
  if (window.HTMLLinkElement) wrapProp(HTMLLinkElement.prototype, "href");

  document.addEventListener("submit", function(e) {
    var form = e.target;
    if (!form || form.tagName !== "FORM") return;
    var method = (form.getAttribute("method") || "GET").toUpperCase();
    var rawAction = form.getAttribute("action") || ACTUAL_URL;
    var actionTarget = unwrapProxy(rawAction);
    var resolvedAction;
    try {
      resolvedAction = new URL(actionTarget, ACTUAL_URL);
    } catch (err) {
      return;
    }
    if (method === "GET") {
      e.preventDefault();
      var fd = new FormData(form);
      fd.forEach(function(val, key) {
        if (typeof val === "string") resolvedAction.searchParams.set(key, val);
      });
      window.location.href = "/proxy?url=" + encodeURIComponent(resolvedAction.toString());
    } else {
      origSetAttr.call(form, "action", "/proxy?url=" + encodeURIComponent(resolvedAction.toString()));
    }
  }, true);

  document.addEventListener("click", function(e) {
    var anchor = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!anchor) return;
    var href = anchor.getAttribute("href");
    if (!href || href.charAt(0) === "#" || /^(javascript|mailto|tel):/i.test(href.trim())) return;
    if (anchor.getAttribute("target") === "_blank") {
      anchor.removeAttribute("target");
    }
    if (href.indexOf("/proxy?") !== 0) {
      e.preventDefault();
      window.location.href = toProxy(href);
    }
  }, true);

  var origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function(input, init) {
      try {
        if (typeof input === "string") {
          if (!isSpecialOrProxied(input)) input = toProxy(input);
        } else if (input && typeof input.url === "string") {
          if (!isSpecialOrProxied(input.url)) input = new Request(toProxy(input.url), input);
        }
      } catch (e) {}
      return origFetch.call(this, input, init);
    };
  }

  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    var args = Array.prototype.slice.call(arguments);
    if (typeof url === "string" && !isSpecialOrProxied(url)) {
      args[1] = toProxy(url);
    }
    return origOpen.apply(this, args);
  };

  window.open = function(url) {
    if (typeof url === "string") {
      window.location.href = toProxy(url);
    }
    return window;
  };
})();
</script>`;
}

function rewriteHtml(html, baseUrl) {
  let out = html;

  // Strip restrictive meta CSP / X-Frame-Options / Referrer tags
  out = out.replace(/<meta[^>]+http-equiv\s*=\s*(["']?)(?:Content-Security-Policy|X-Frame-Options)\1[^>]*>/gi, '');
  out = out.replace(/<meta[^>]+name\s*=\s*(["']?)referrer\1[^>]*>/gi, '');

  // Rewrite meta refresh URLs
  out = out.replace(
    /(<meta[^>]+http-equiv\s*=\s*(["']?)refresh\2[^>]*content\s*=\s*(["']))([^"']*)(\3[^>]*>)/gi,
    (match, pre, q1, q2, contentVal, post) => {
      const rewrittenContent = contentVal.replace(/(url\s*=\s*)(.+)$/i, (m, p, ref) => {
        return `${p}${toProxyHref(ref, baseUrl)}`;
      });
      return `${pre}${rewrittenContent}${post}`;
    }
  );

  // Strip integrity and nonce attributes
  out = out.replace(/\s+(?:integrity|nonce)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Skip rewriting non-fetching metadata links (dns-prefetch, preconnect, canonical)
  const nonFetchLinkRe = /\brel\s*=\s*(?:"(?:dns-prefetch|preconnect|canonical|pingback)"|'(?:dns-prefetch|preconnect|canonical|pingback)')/i;

  // Rewrite URL-bearing HTML attributes
  out = out.replace(
    /(<link\b[^>]*>)|(\s(?:href|src|action|poster|data-src)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
    (match, linkTag, prefix, dq, sq, uq) => {
      if (linkTag) {
        if (nonFetchLinkRe.test(linkTag)) return linkTag;
        return linkTag.replace(
          /(\shref\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i,
          (lm, lp, ldq, lsq, luq) => {
            const val = ldq ?? lsq ?? luq ?? '';
            const quote = ldq !== undefined ? '"' : lsq !== undefined ? "'" : '"';
            return `${lp}${quote}${toProxyHref(val, baseUrl)}${quote}`;
          }
        );
      }
      const val = dq ?? sq ?? uq ?? '';
      const quote = dq !== undefined ? '"' : sq !== undefined ? "'" : '"';
      const rewritten = toProxyHref(val, baseUrl);
      return `${prefix}${quote}${rewritten}${quote}`;
    }
  );

  // Rewrite srcset attributes
  out = out.replace(/(\ssrcset\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (match, prefix, dq, sq) => {
    const rawSet = dq ?? sq ?? '';
    const quote = dq !== undefined ? '"' : "'";
    const rewrittenSet = rawSet
      .split(',')
      .map((entry) => {
        const parts = entry.trim().split(/\s+/);
        if (!parts[0]) return entry;
        parts[0] = toProxyHref(parts[0], baseUrl);
        return parts.join(' ');
      })
      .join(', ');
    return `${prefix}${quote}${rewrittenSet}${quote}`;
  });

  // Rewrite inline style="..." url(...)
  out = out.replace(/(\sstyle\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (match, prefix, dq, sq) => {
    const rawStyle = dq ?? sq ?? '';
    const quote = dq !== undefined ? '"' : "'";
    return `${prefix}${quote}${rewriteCss(rawStyle, baseUrl)}${quote}`;
  });

  // Rewrite <style> blocks
  out = out.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (match, open, cssBody, close) => {
    return `${open}${rewriteCss(cssBody, baseUrl)}${close}`;
  });

  const shim = buildInjectedClientScript(baseUrl);
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (headTag) => `${headTag}\n${shim}`);
  } else if (/<html[^>]*>/i.test(out)) {
    out = out.replace(/<html[^>]*>/i, (htmlTag) => `${htmlTag}\n<head>${shim}</head>`);
  } else {
    out = `${shim}\n${out}`;
  }

  return out;
}

function renderProxyErrorPage(statusCode, title, message, targetUrl) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Proxy Error</title>
  <style>
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #101218;
      color: #e6eaf2;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      max-width: 520px;
      width: 100%;
      background: #191d26;
      border: 1px solid #2b3242;
      border-radius: 16px;
      padding: 24px;
    }
    .badge {
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      background: #332028;
      color: #ff7a90;
      margin-bottom: 12px;
    }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { margin: 0 0 12px; font-size: 14px; color: #aeb6c7; line-height: 1.5; word-break: break-word; }
    code {
      display: block;
      padding: 10px 12px;
      border-radius: 10px;
      background: #101218;
      color: #8ab4f8;
      font-size: 12px;
      overflow-x: auto;
    }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">HTTP ${escapeHtml(statusCode)}</span>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    ${targetUrl ? `<code>${escapeHtml(targetUrl)}</code>` : ''}
  </div>
</body>
</html>`;
}

async function readResponseWithLimit(response, maxBytes) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Upstream response exceeded size limit.');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

app.options(['/proxy', '/app/proxy'], (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.status(204).end();
});

app.all(['/proxy', '/app/proxy'], async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    return res.status(400).send(renderProxyErrorPage(400, 'Missing URL', 'Provide a target ?url= parameter to browse.', ''));
  }

  let currentUrl;
  try {
    currentUrl = (await validateAndResolveTarget(rawUrl)).toString();
  } catch (err) {
    return res.status(400).send(renderProxyErrorPage(400, 'Invalid or Blocked URL', err.message, rawUrl));
  }

  let method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
    method = 'GET';
  }

  let bodyBuffer = Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body : undefined;

  try {
    let upstreamRes = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const headers = {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'accept': req.headers.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,image/*,*/*;q=0.8',
        'accept-language': req.headers['accept-language'] || 'en-US,en;q=0.9',
      };

      if (method === 'POST' && bodyBuffer) {
        headers['content-type'] = req.headers['content-type'] || 'application/x-www-form-urlencoded';
      }

      upstreamRes = await fetch(currentUrl, {
        method,
        headers,
        body: method === 'POST' ? bodyBuffer : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      });

      const isRedirect = [301, 302, 303, 307, 308].includes(upstreamRes.status);
      const location = upstreamRes.headers.get('location');
      if (isRedirect && location) {
        if (hop === MAX_REDIRECTS) {
          return res.status(502).send(renderProxyErrorPage(502, 'Too Many Redirects', 'The target site redirected too many times.', currentUrl));
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = (await validateAndResolveTarget(nextUrl)).toString();
        if ([301, 302, 303].includes(upstreamRes.status)) {
          method = 'GET';
          bodyBuffer = undefined;
        }
        continue;
      }
      break;
    }

    const contentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
    const lowerType = contentType.toLowerCase();

    const stripHeaders = new Set([
      'x-frame-options',
      'content-security-policy',
      'content-security-policy-report-only',
      'cross-origin-embedder-policy',
      'cross-origin-opener-policy',
      'cross-origin-resource-policy',
      'referrer-policy',
      'set-cookie',
      'content-length',
      'content-encoding',
      'transfer-encoding',
      'strict-transport-security',
    ]);

    upstreamRes.headers.forEach((value, key) => {
      if (!stripHeaders.has(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });

    const buffer = await readResponseWithLimit(upstreamRes, MAX_BODY_BYTES);
    res.status(upstreamRes.status);

    if (lowerType.includes('text/html') || lowerType.includes('application/xhtml+xml')) {
      const html = buffer.toString('utf8');
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return res.send(rewriteHtml(html, currentUrl));
    }

    if (lowerType.includes('text/css')) {
      const css = buffer.toString('utf8');
      res.setHeader('content-type', 'text/css; charset=utf-8');
      return res.send(rewriteCss(css, currentUrl));
    }

    res.setHeader('content-type', contentType);
    return res.send(buffer);
  } catch (err) {
    return res
      .status(502)
      .send(
        renderProxyErrorPage(
          502,
          'Could Not Load Page',
          err?.name === 'TimeoutError'
            ? 'The target website took too long to respond.'
            : err?.message || 'Unable to reach the requested website.',
          currentUrl
        )
      );
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get(['/app', '/app/', '/portal', '/portal/', '/portal.html'], (req, res) => {
  try {
    const html = fs.readFileSync(path.join(__dirname, 'portal.html'), 'utf8');
    const injected = html.replace(
      '<head>',
      '<head>\n  <script>window.__CHERRI_SERVER_PROXY__ = true;</script>'
    );
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return res.send(injected);
  } catch {
    return res.sendFile(path.join(__dirname, 'portal.html'));
  }
});

app.get('/favicon.ico', (req, res) => {
  res.sendFile(path.join(__dirname, 'assets/img/fav.png'));
});

app.use(
  express.static(__dirname, {
    dotfiles: 'ignore',
    extensions: ['html'],
  })
);

app.use((req, res) => {
  const referer = req.headers.referer;
  if (referer && (req.method === 'GET' || req.method === 'HEAD' || req.method === 'POST')) {
    try {
      const refUrl = new URL(referer);
      if (refUrl.pathname === '/proxy' && refUrl.searchParams.has('url')) {
        const upstreamBase = refUrl.searchParams.get('url');
        const resolved = new URL(req.originalUrl, upstreamBase);
        if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
          return res.redirect(req.method === 'POST' ? 307 : 302, `/proxy?url=${encodeURIComponent(resolved.toString())}`);
        }
      }
    } catch {
      // Ignore malformed referer
    }
  }

  if (req.accepts('html')) {
    return res.status(404).sendFile(path.join(__dirname, '404.html'));
  }
  res.status(404).json({ error: 'Not found' });
});

app.listen(PORT, HOST, () => {
  console.log(`Cherri server listening on http://${HOST}:${PORT}`);
});
