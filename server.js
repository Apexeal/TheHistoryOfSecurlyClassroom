import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const MAX_REQUEST_BYTES = 5 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 15 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15000;
const MAX_BARE_HEADER_CHUNK = 3072;

const BLOCKED_PREFIXES = [
  "/server.js",
  "/package.json",
  "/package-lock.json",
  "/bun.lock",
  "/metadata.json",
  "/build-uv.js",
  "/.gitignore",
  "/ultraviolet-main",
  "/node_modules",
];

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "accept-encoding",
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "content-encoding",
  "content-length",
]);

function ipv4ToInt(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isPrivateIpv4(ip) {
  const n = ipv4ToInt(ip);
  if (n === null) return true;

  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8
  if (first === 10) return true; // 10.0.0.0/8
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
  if (first === 127) return true; // 127.0.0.0/8 loopback
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12
  if (first === 192 && second === 0) {
    const third = (n >>> 8) & 0xff;
    if (third === 0 || third === 2) return true; // 192.0.0.0/24, 192.0.2.0/24
  }
  if (first === 192 && second === 168) return true; // 192.168.0.0/16
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15
  if (first === 198 && second === 51 && ((n >>> 8) & 0xff) === 100) return true; // TEST-NET-2
  if (first === 203 && second === 0 && ((n >>> 8) & 0xff) === 113) return true; // TEST-NET-3
  if (first >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)

  return false;
}

function isPrivateOrReservedIp(rawIp) {
  const cleaned = rawIp.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  const family = net.isIP(cleaned);

  if (family === 4) {
    return isPrivateIpv4(cleaned);
  }

  if (family === 6) {
    if (cleaned === "::" || cleaned === "::1") return true;

    if (cleaned.startsWith("::ffff:")) {
      const mapped = cleaned.slice(7);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpv4(mapped);
      }
      // Hex IPv4-mapped form e.g. ::ffff:7f00:1
      const hexParts = mapped.split(":");
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateIpv4(ipv4);
        }
      }
      return true;
    }

    const firstHextet = parseInt(cleaned.split(":")[0] || "0", 16);
    if (Number.isNaN(firstHextet)) return true;
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (cleaned.startsWith("64:ff9b:") || cleaned.startsWith("2001:db8:") || cleaned.startsWith("100::")) {
      return true;
    }

    return false;
  }

  return true;
}

async function validateTargetUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid target URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS protocols are permitted.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Embedded URL credentials are not permitted.");
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".localdomain") ||
    hostname === "ip6-localhost" ||
    hostname === "ip6-loopback"
  ) {
    throw new Error("Local or internal hostnames are blocked.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error("Target IP address is in a private or reserved range.");
    }
    return parsed;
  }

  let resolved;
  try {
    resolved = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("Unable to resolve target hostname.");
  }

  if (!Array.isArray(resolved) || resolved.length === 0) {
    throw new Error("No DNS records found for target hostname.");
  }

  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error("Target resolves to a private or reserved network address.");
    }
  }

  return parsed;
}

function readBareRequestHeaders(reqHeaders) {
  const splitEntries = [];
  for (const [key, val] of Object.entries(reqHeaders)) {
    const lower = key.toLowerCase();
    if (lower.startsWith("x-bare-headers-")) {
      const idx = Number.parseInt(lower.slice("x-bare-headers-".length), 10);
      if (Number.isNaN(idx) || idx < 0) {
        throw new Error("Invalid split header index.");
      }
      const strVal = Array.isArray(val) ? val.join("") : String(val ?? "");
      if (!strVal.startsWith(";")) {
        throw new Error("Split Bare header must begin with ';'.");
      }
      splitEntries[idx] = strVal.slice(1);
    }
  }

  let rawJson;
  if (splitEntries.length > 0) {
    rawJson = splitEntries.join("");
  } else if (typeof reqHeaders["x-bare-headers"] === "string") {
    rawJson = reqHeaders["x-bare-headers"];
  } else {
    return {};
  }

  const parsed = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("x-bare-headers must be a JSON object.");
  }
  return parsed;
}

function toSafeHeaderJson(obj) {
  return JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (ch) => {
    return "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0");
  });
}

function writeSplitBareHeaders(res, jsonStr) {
  if (jsonStr.length <= MAX_BARE_HEADER_CHUNK) {
    res.setHeader("x-bare-headers", jsonStr);
    return;
  }
  let index = 0;
  for (let offset = 0; offset < jsonStr.length; offset += MAX_BARE_HEADER_CHUNK) {
    res.setHeader(`x-bare-headers-${index++}`, `;${jsonStr.slice(offset, offset + MAX_BARE_HEADER_CHUNK)}`);
  }
}

async function readLimitedBody(response, limitBytes) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limitBytes) {
        await reader.cancel();
        throw new Error("UPSTREAM_TOO_LARGE");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total);
}

const app = express();
app.disable("x-powered-by");

// Block direct access to server internals & build sources
app.use((req, res, next) => {
  const lowerPath = req.path.toLowerCase();
  if (BLOCKED_PREFIXES.some((prefix) => lowerPath === prefix || lowerPath.startsWith(`${prefix}/`))) {
    res.status(404).type("text/plain").send("Not Found");
    return;
  }
  next();
});

// Avoid noisy favicon 404s
app.get("/favicon.ico", (_req, res) => {
  res.status(204).end();
});

// CORS headers for Bare v3 endpoints (compatible with GitHub Pages cross-origin usage)
app.use("/bare", (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Expose-Headers", "*");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});

app.get(["/bare", "/bare/"], (_req, res) => {
  res.json({
    versions: ["v3"],
    language: "NodeJS",
    memoryUsage: Math.round((process.memoryUsage().rss / 1024 / 1024) * 100) / 100,
    project: {
      name: "ultraviolet-bare-v3",
      description: "Embedded Bare v3 server for Ultraviolet",
      version: "3.0.0",
    },
  });
});

app.all(
  ["/bare/v3", "/bare/v3/"],
  express.raw({ type: "*/*", limit: MAX_REQUEST_BYTES }),
  async (req, res) => {
    const rawTarget = req.headers["x-bare-url"];
    if (typeof rawTarget !== "string" || !rawTarget.trim()) {
      res.status(400).json({
        code: "MISSING_BARE_HEADER",
        id: "request.headers.x-bare-url",
        message: "Missing x-bare-url header.",
      });
      return;
    }

    let targetUrl;
    try {
      targetUrl = await validateTargetUrl(rawTarget.trim());
    } catch (err) {
      res.status(400).json({
        code: "INVALID_BARE_URL",
        id: "request.headers.x-bare-url",
        message: err instanceof Error ? err.message : "Invalid target URL.",
      });
      return;
    }

    let bareHeaders;
    try {
      bareHeaders = readBareRequestHeaders(req.headers);
    } catch (err) {
      res.status(400).json({
        code: "INVALID_BARE_HEADER",
        id: "request.headers.x-bare-headers",
        message: err instanceof Error ? err.message : "Malformed x-bare-headers.",
      });
      return;
    }

    const forwardHeaders = new Headers();
    for (const [key, value] of Object.entries(bareHeaders)) {
      if (value === undefined || value === null) continue;
      const lowerKey = key.toLowerCase();
      if (HOP_BY_HOP_REQUEST_HEADERS.has(lowerKey)) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          forwardHeaders.append(lowerKey, String(item));
        }
      } else {
        forwardHeaders.set(lowerKey, String(value));
      }
    }
    forwardHeaders.set("host", targetUrl.host);

    const method = req.method.toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD" && Buffer.isBuffer(req.body) && req.body.length > 0;

    let upstreamRes;
    try {
      upstreamRes = await fetch(targetUrl.href, {
        method,
        headers: forwardHeaders,
        body: hasBody ? req.body : undefined,
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      res.status(502).json({
        code: "HOST_NOT_FOUND",
        id: "response.fetch",
        message: "Upstream server did not respond in time or failed to connect.",
      });
      return;
    }

    let bodyBuffer;
    const isEmptyStatus =
      method === "HEAD" ||
      upstreamRes.status === 204 ||
      upstreamRes.status === 205 ||
      upstreamRes.status === 304;

    if (isEmptyStatus) {
      try {
        await upstreamRes.body?.cancel();
      } catch {
        // ignore cancel errors
      }
      bodyBuffer = Buffer.alloc(0);
    } else {
      try {
        bodyBuffer = await readLimitedBody(upstreamRes, MAX_RESPONSE_BYTES);
      } catch (err) {
        if (err instanceof Error && err.message === "UPSTREAM_TOO_LARGE") {
          res.status(413).json({
            code: "RESPONSE_TOO_LARGE",
            id: "response.body",
            message: "Upstream response exceeded the 15 MB limit.",
          });
          return;
        }
        res.status(502).json({
          code: "UNKNOWN",
          id: "response.body",
          message: "Failed while reading upstream response.",
        });
        return;
      }
    }

    const upstreamHeaders = {};
    for (const [key, value] of upstreamRes.headers.entries()) {
      const lower = key.toLowerCase();
      if (lower === "set-cookie" || STRIPPED_RESPONSE_HEADERS.has(lower)) continue;
      upstreamHeaders[lower] = value;
    }

    if (typeof upstreamRes.headers.getSetCookie === "function") {
      const cookies = upstreamRes.headers.getSetCookie();
      if (cookies.length > 0) {
        upstreamHeaders["set-cookie"] = cookies;
      }
    }

    const safeStatusText = String(upstreamRes.statusText || "").replace(/[^\x20-\x7e]/g, "");
    const safeHeadersJson = toSafeHeaderJson(upstreamHeaders);

    res.setHeader("x-bare-status", String(upstreamRes.status));
    res.setHeader("x-bare-status-text", safeStatusText);
    writeSplitBareHeaders(res, safeHeadersJson);
    res.setHeader("Cache-Control", "no-store");

    if (isEmptyStatus) {
      res.status(204).end();
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", upstreamRes.headers.get("content-type") || "application/octet-stream");
    res.send(bodyBuffer);
  }
);

// Inject local Bare server flag into portal.html when served by Node.js
app.get(["/portal.html", "/portal", "/app", "/app.html"], (_req, res) => {
  const portalPath = path.join(__dirname, "portal.html");
  fs.readFile(portalPath, "utf8", (err, html) => {
    if (err) {
      res.status(404).type("text/plain").send("Portal not found");
      return;
    }
    const injected = html.replace(
      "</head>",
      "  <script>window.__UV_LOCAL_SERVER__ = true;</script>\n</head>"
    );
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.send(injected);
  });
});

// Service Worker headers for Ultraviolet
app.get("/uv/sw.js", (_req, res) => {
  res.setHeader("Service-Worker-Allowed", "/");
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(path.join(__dirname, "uv", "sw.js"));
});

// Static assets (mirrors GitHub Pages layout)
app.use(
  express.static(__dirname, {
    index: "index.html",
    extensions: ["html"],
    dotfiles: "deny",
  })
);

app.use((_req, res) => {
  const notFoundPath = path.join(__dirname, "404.html");
  if (fs.existsSync(notFoundPath)) {
    res.status(404).sendFile(notFoundPath);
    return;
  }
  res.status(404).type("text/plain").send("Not Found");
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
