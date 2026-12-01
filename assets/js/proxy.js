(function () {
  const SEARCH_ENGINES = {
    DuckDuckGo: "https://lite.duckduckgo.com/lite/?q=",
    Brave: "https://search.brave.com/search?q=",
    Qwant: "https://www.qwant.com/?q=",
    Google: "https://www.google.com/search?q=",
    Bing: "https://www.bing.com/search?q=",
    Startpage: "https://www.startpage.com/do/search?q=",
  };

  const JS_RELAYS = [
    (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
    (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
  ];

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function decodeHtmlEntities(str) {
    return String(str)
      .replace(/&amp;/gi, "&")
      .replace(/&#38;/gi, "&")
      .replace(/&#x26;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  function getProxyServerBase() {
    const saved = (localStorage.getItem("cherri_proxyServer") || "").trim().replace(/\/+$/, "");
    if (!saved) return "";
    try {
      const u = new URL(saved);
      if (u.protocol === "http:" || u.protocol === "https:") {
        return u.origin + u.pathname.replace(/\/+$/, "");
      }
    } catch {
      return "";
    }
    return "";
  }

  function hasLocalServerProxy() {
    return window.__CHERRI_SERVER_PROXY__ === true;
  }

  function getBackendMode() {
    return localStorage.getItem("cherri_backend") || "Auto (JS + Server)";
  }

  function resolveTransportTarget() {
    const mode = getBackendMode();
    const customBase = getProxyServerBase();

    if (mode === "JS Proxy (Client-Side)") {
      return { kind: "js" };
    }
    if (customBase) {
      return { kind: "server", base: customBase };
    }
    if (hasLocalServerProxy()) {
      return { kind: "server", base: "" };
    }
    return { kind: "js" };
  }

  function resolveInputToUrl(rawInput) {
    const raw = (rawInput || "").trim();
    if (!raw) return null;

    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          return parsed.href;
        }
      } catch {
        return null;
      }
      return null;
    }

    if (!/\s/.test(raw) && /^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}([:/?#].*)?$/.test(raw)) {
      try {
        return new URL("https://" + raw).href;
      } catch {
        return null;
      }
    }

    const engine = localStorage.getItem("cherri_searchEngine") || "DuckDuckGo";
    const prefix = SEARCH_ENGINES[engine] || SEARCH_ENGINES.DuckDuckGo;
    return prefix + encodeURIComponent(raw);
  }

  function resolveAbsoluteRef(rawRef, baseUrl) {
    const decoded = decodeHtmlEntities(rawRef).trim();
    if (!decoded || decoded.startsWith("#") || /^(javascript|mailto|tel|data|blob|about):/i.test(decoded)) {
      return rawRef;
    }
    try {
      const resolved = new URL(decoded, baseUrl);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
        return rawRef;
      }
      return resolved.href;
    } catch {
      return rawRef;
    }
  }

  function rewriteCss(css, baseUrl) {
    let out = css.replace(/@import\s+(?:url\()?(["'])([^"']+)\1\)?/gi, (_m, quote, ref) => {
      return `@import url(${quote}${resolveAbsoluteRef(ref, baseUrl)}${quote})`;
    });
    out = out.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (match, quote, ref) => {
      const trimmed = ref.trim();
      if (!trimmed || trimmed.startsWith("#") || /^(data|blob):/i.test(trimmed)) {
        return match;
      }
      return `url(${quote}${resolveAbsoluteRef(trimmed, baseUrl)}${quote})`;
    });
    return out;
  }

  function buildJsClientRuntime(baseUrl) {
    const safeBase = JSON.stringify(baseUrl).replace(/</g, "\\u003c");
    return `<script>
(function(){
  var ACTUAL_URL = ${safeBase};
  var pendingFetches = {};
  var seq = 0;

  function isSpecial(ref) {
    var t = String(ref || "").trim();
    return !t || t.charAt(0) === "#" || /^(javascript|mailto|tel|data|blob|about):/i.test(t);
  }

  function resolveAgainstBase(ref) {
    if (isSpecial(ref)) return ref;
    try {
      return new URL(String(ref).trim(), ACTUAL_URL).href;
    } catch (e) {
      return ref;
    }
  }

  function notifyParent(type, payload) {
    try {
      window.parent.postMessage(Object.assign({ type: type }, payload), "*");
    } catch (e) {}
  }

  window.addEventListener("message", function(event) {
    var d = event.data;
    if (!d || d.type !== "cherri-js-fetch-res" || !d.id) return;
    var resolver = pendingFetches[d.id];
    if (!resolver) return;
    delete pendingFetches[d.id];
    if (d.error) {
      resolver.reject(new Error(d.error));
    } else {
      resolver.resolve(new Response(d.body, {
        status: d.status || 200,
        headers: { "content-type": d.contentType || "text/plain; charset=utf-8" }
      }));
    }
  });

  function relayFetch(url, init) {
    return new Promise(function(resolve, reject) {
      var id = "f_" + (++seq);
      pendingFetches[id] = { resolve: resolve, reject: reject };
      notifyParent("cherri-js-fetch", {
        id: id,
        url: url,
        method: (init && init.method) || "GET"
      });
      setTimeout(function() {
        if (pendingFetches[id]) {
          delete pendingFetches[id];
          reject(new Error("Request timed out"));
        }
      }, 12000);
    });
  }

  ["pushState", "replaceState"].forEach(function(fn) {
    var orig = history[fn];
    if (typeof orig !== "function") return;
    history[fn] = function(state, title, url) {
      if (typeof url === "string" && url.length > 0) {
        try {
          ACTUAL_URL = new URL(url, ACTUAL_URL).href;
          notifyParent("cherri-proxy-nav", { url: ACTUAL_URL });
        } catch (e) {}
      }
      try {
        return orig.call(history, state, title, "#");
      } catch (e) {
        return undefined;
      }
    };
  });

  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    if (typeof name === "string" && typeof value === "string") {
      var lower = name.toLowerCase();
      if ((lower === "src" || lower === "href" || lower === "action" || lower === "poster" || lower === "data-src") && !isSpecial(value)) {
        value = resolveAgainstBase(value);
      }
    }
    return origSetAttr.call(this, name, value);
  };

  document.addEventListener("click", function(e) {
    var anchor = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!anchor) return;
    var href = anchor.getAttribute("href");
    if (!href || isSpecial(href)) return;
    try {
      var next = new URL(href, ACTUAL_URL);
      if (next.protocol === "http:" || next.protocol === "https:") {
        e.preventDefault();
        notifyParent("cherri-js-nav", { url: next.href });
      }
    } catch (err) {}
  }, true);

  document.addEventListener("submit", function(e) {
    var form = e.target;
    if (!form || form.tagName !== "FORM") return;
    var method = (form.getAttribute("method") || "GET").toUpperCase();
    var rawAction = form.getAttribute("action") || ACTUAL_URL;
    try {
      var u = new URL(rawAction, ACTUAL_URL);
      if (u.protocol !== "http:" && u.protocol !== "https:") return;
      if (method === "GET") {
        e.preventDefault();
        new FormData(form).forEach(function(val, key) {
          if (typeof val === "string") u.searchParams.set(key, val);
        });
        notifyParent("cherri-js-nav", { url: u.href });
      }
    } catch (err) {}
  }, true);

  var origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function(input, init) {
      var rawUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
      var resolved = resolveAgainstBase(rawUrl);
      if (/^https?:\\/\\//i.test(resolved)) {
        return origFetch.call(this, resolved, init).catch(function() {
          return relayFetch(resolved, init);
        });
      }
      return origFetch.call(this, input, init);
    };
  }

  window.open = function(url) {
    if (typeof url === "string") {
      var next = resolveAgainstBase(url);
      if (/^https?:\\/\\//i.test(next)) {
        notifyParent("cherri-js-nav", { url: next });
      }
    }
    return window;
  };
})();
<\/script>`;
  }

  function rewriteHtmlForJsProxy(html, baseUrl) {
    let out = html
      .replace(/<meta[^>]+http-equiv\s*=\s*(["']?)(?:Content-Security-Policy|X-Frame-Options)\1[^>]*>/gi, "")
      .replace(/<meta[^>]+name\s*=\s*(["']?)referrer\1[^>]*>/gi, "")
      .replace(/\s+(?:integrity|nonce)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

    out = out.replace(
      /(\s(?:href|src|action|poster|data-src)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
      (_m, prefix, dq, sq, uq) => {
        const val = dq ?? sq ?? uq ?? "";
        const quote = dq !== undefined ? '"' : sq !== undefined ? "'" : '"';
        return `${prefix}${quote}${resolveAbsoluteRef(val, baseUrl)}${quote}`;
      }
    );

    out = out.replace(/(\ssrcset\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (_m, prefix, dq, sq) => {
      const rawSet = dq ?? sq ?? "";
      const quote = dq !== undefined ? '"' : "'";
      const rewritten = rawSet
        .split(",")
        .map((entry) => {
          const parts = entry.trim().split(/\s+/);
          if (!parts[0]) return entry;
          parts[0] = resolveAbsoluteRef(parts[0], baseUrl);
          return parts.join(" ");
        })
        .join(", ");
      return `${prefix}${quote}${rewritten}${quote}`;
    });

    out = out.replace(/(\sstyle\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (_m, prefix, dq, sq) => {
      const rawStyle = dq ?? sq ?? "";
      const quote = dq !== undefined ? '"' : "'";
      return `${prefix}${quote}${rewriteCss(rawStyle, baseUrl)}${quote}`;
    });

    out = out.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open, cssBody, close) => {
      return `${open}${rewriteCss(cssBody, baseUrl)}${close}`;
    });

    const runtime = buildJsClientRuntime(baseUrl);
    const baseTag = `<base href="${escapeHtml(baseUrl)}">`;
    if (/<head[^>]*>/i.test(out)) {
      return out.replace(/<head[^>]*>/i, (tag) => `${tag}\n${baseTag}\n${runtime}`);
    }
    return `${baseTag}\n${runtime}\n${out}`;
  }

  async function fetchViaJsRelays(targetUrl) {
    let lastError = "Could not reach public CORS relays.";
    for (const buildUrl of JS_RELAYS) {
      try {
        const res = await fetch(buildUrl(targetUrl), {
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) {
          lastError = `Relay returned HTTP ${res.status}`;
          continue;
        }
        const text = await res.text();
        if (text && text.length > 0) {
          return {
            status: res.status,
            contentType: res.headers.get("content-type") || "text/html; charset=utf-8",
            text,
          };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Network request failed.";
      }
    }
    throw new Error(lastError);
  }

  function renderFallbackPage(targetUrl, errorMessage) {
    const safeTarget = escapeHtml(targetUrl);
    const safeError = escapeHtml(errorMessage || "Unable to fetch this site directly from browser JavaScript.");
    const jsonTarget = JSON.stringify(targetUrl).replace(/</g, "\\u003c");
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Proxy Notice</title>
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
      max-width: 540px;
      width: 100%;
      background: #191d26;
      border: 1px solid #2b3242;
      border-radius: 16px;
      padding: 24px;
    }
    h1 { margin: 0 0 10px; font-size: 20px; }
    p { margin: 0 0 14px; font-size: 14px; color: #aeb6c7; line-height: 1.55; word-break: break-word; }
    code { background: #101218; padding: 2px 6px; border-radius: 6px; color: #8ab4f8; }
    form { display: flex; gap: 8px; margin-bottom: 14px; flex-wrap: wrap; }
    input {
      flex: 1;
      min-width: 200px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid #2b3242;
      background: #101218;
      color: #fff;
      font-size: 13px;
    }
    button, a.btn {
      background: #e14b6a;
      color: #fff;
      border: none;
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      display: inline-block;
    }
    .btn-alt {
      background: #242a38;
      border: 1px solid #353d52;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>Could Not Load Page in JS Proxy</h1>
    <p>${safeError}</p>
    <p>Target: <code>${safeTarget}</code></p>
    <form id="setupForm">
      <input id="backendUrl" type="url" placeholder="Optional custom server URL (https://...)" required>
      <button type="submit">Connect Server</button>
    </form>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button id="retryBtn" class="btn-alt" type="button">Retry JS Proxy</button>
      <a class="btn btn-alt" href="${safeTarget}" target="_top" rel="noopener noreferrer">Open Directly</a>
    </div>
  </div>
  <script>
    document.getElementById("setupForm").addEventListener("submit", function(e) {
      e.preventDefault();
      var val = document.getElementById("backendUrl").value.trim();
      if (val) {
        window.parent.postMessage({ type: "cherri-set-proxy-server", serverUrl: val, retryUrl: ${jsonTarget} }, "*");
      }
    });
    document.getElementById("retryBtn").addEventListener("click", function() {
      window.parent.postMessage({ type: "cherri-js-nav", url: ${jsonTarget} }, "*");
    });
  <\/script>
</body>
</html>`;
  }

  async function navigate(targetUrl, frameEl, onFinish) {
    const transport = resolveTransportTarget();

    if (transport.kind === "server") {
      frameEl.removeAttribute("srcdoc");
      frameEl.src = `${transport.base}/proxy?url=${encodeURIComponent(targetUrl)}`;
      return;
    }

    try {
      const result = await fetchViaJsRelays(targetUrl);
      frameEl.removeAttribute("src");
      frameEl.srcdoc = rewriteHtmlForJsProxy(result.text, targetUrl);
    } catch (err) {
      frameEl.removeAttribute("src");
      frameEl.srcdoc = renderFallbackPage(
        targetUrl,
        err instanceof Error ? err.message : "Public CORS relays did not respond."
      );
    } finally {
      if (typeof onFinish === "function") onFinish();
    }
  }

  async function handleChildFetch(id, targetUrl, sourceWin) {
    try {
      const res = await fetchViaJsRelays(targetUrl);
      sourceWin?.postMessage(
        {
          type: "cherri-js-fetch-res",
          id,
          status: res.status,
          contentType: res.contentType,
          body: res.text,
        },
        "*"
      );
    } catch (err) {
      sourceWin?.postMessage(
        {
          type: "cherri-js-fetch-res",
          id,
          error: err instanceof Error ? err.message : "Relay fetch failed",
        },
        "*"
      );
    }
  }

  window.CherriProxy = {
    resolveInputToUrl,
    getProxyServerBase,
    resolveTransportTarget,
    navigate,
    handleChildFetch,
  };
})();
