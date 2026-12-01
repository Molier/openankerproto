/**
 * Zero-dependency static file server for local development.
 *
 * Web Bluetooth requires a secure context: `https://` or `localhost`. Serving on
 * 127.0.0.1 counts, so no certificates are needed.
 *
 * Usage:
 *   node scripts/serve.mjs [--port 8080] [--quiet]
 *   node scripts/serve.mjs --base /repo-name/     # emulate a Pages project site
 *   node scripts/serve.mjs --dir dist             # serve any built directory
 *
 * Every request is logged as `METHOD path status bytes latency` so a page that
 * loads but does nothing can be traced to the exact missing file. `--quiet`
 * silences the access log. `--port 0` binds an arbitrary free port and prints
 * the one it got, which is what the tests use.
 *
 * With `--base`, `dist/` is served under that prefix (as GitHub Pages does for a
 * project site) instead of the working directory. Build first with the same
 * base: `npm run build -- --base /repo-name/`.
 */

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

/** Numeric CLI argument. 0 is a real value (an ephemeral port), so not `||`. */
function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  const value = Number(process.argv[i + 1]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** String CLI argument (paths must not go through Number()). */
function strArg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : process.argv[i + 1];
}

const port = arg("--port", 8080);
const quiet = process.argv.includes("--quiet");
const rawBase = strArg("--base", null);
const rawDir = strArg("--dir", null);
// `--base /` means "the build at the site root": it still selects dist/, but must
// not become a path prefix, or every nested asset (/src/app.js) falls outside it.
const basePrefix = rawBase ? String(rawBase).replace(/^\/+|\/+$/g, "") : null;
const base = basePrefix ? `/${basePrefix}` : null;
const root = rawDir
  ? resolve(rawDir)
  : rawBase ? resolve(join(webRoot, "dist")) : webRoot;

const server = createServer((req, res) => {
  const started = process.hrtime.bigint();
  const url = new URL(req.url, "http://localhost");
  let path = decodeURIComponent(url.pathname);
  const done = (status, bytes = 0) => {
    if (quiet) return;
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const line = `${req.method} ${req.url} ${status} ${bytes}B ${ms.toFixed(1)}ms`;
    // 4xx/5xx go to stderr so they stand out (and survive `> access.log`).
    (status >= 400 ? process.stderr : process.stdout).write(`${line}\n`);
  };
  if (base) {
    if (path === base) path = "/";
    else if (path.startsWith(`${base}/`)) path = path.slice(base.length);
    else {
      done(404);
      res.writeHead(404, { "content-type": "text/plain" }).end("outside base path");
      return;
    }
  }
  let rel = normalize(path).replace(/^(\.\.[/\\])+/, "");
  if (rel === "/" || rel === "\\" || rel === ".") rel = "/index.html";

  const file = join(root, rel);
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) {
    done(404);
    res.writeHead(404, { "content-type": "text/plain" }).end("404 not found");
    return;
  }

  const body = readFileSync(file);
  done(200, body.length);
  res.writeHead(200, {
    "content-type": MIME[extname(file)] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  res.end(body);
});

server.listen(port, "127.0.0.1", () => {
  const bound = server.address().port;
  console.log(`Anker BLE web client: http://127.0.0.1:${bound}${base ?? "/"}`);
  console.log(`serving ${relative(webRoot, root) || "."}/${base ? ` under the ${base}/ prefix (GitHub Pages project-site layout)` : ""}`);
  console.log("Open in Chrome or Edge. Web Bluetooth needs a secure context;");
  console.log("127.0.0.1 counts as one, so no certificate is required.");
});
