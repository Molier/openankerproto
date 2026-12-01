/**
 * The dev server is what `npm run serve` and `npm run preview:pages` use, so it
 * has to serve the build the same way GitHub Pages does. These checks run the
 * real script as a child process and speak HTTP to it.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "serve.mjs");

/** Spawn the server on an ephemeral port and wait for it to report that port. */
async function startServer(args) {
  const child = spawn(process.execPath, [script, "--port", "0", ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const lines = [];
  child.stdout.on("data", (chunk) => lines.push(...chunk.toString().split("\n").filter(Boolean)));
  child.stderr.on("data", (chunk) => lines.push(...chunk.toString().split("\n").filter(Boolean)));

  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start: ${lines.join(" | ")}`)), 5000);
    const poll = setInterval(() => {
      const match = lines.join("\n").match(/127\.0\.0\.1:(\d+)/);
      if (!match) return;
      clearInterval(poll);
      clearTimeout(timer);
      resolve(Number(match[1]));
    }, 25);
  });
  return { child, port, lines };
}

/** Build a tiny stand-in for `dist/`. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "anker-serve-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>fixture</title>");
  writeFileSync(join(dir, "src", "app.js"), "export const ok = 1;\n");
  return dir;
}

const waitForLog = async (lines, predicate, timeoutMs = 2000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (lines.some(predicate)) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
};

test("--base / serves the build at the site root, nested assets included", async (t) => {
  const dir = fixture();
  const { child, port, lines } = await startServer(["--base", "/", "--dir", dir]);
  t.after(() => {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  const index = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(index.status, 200);
  assert.match(await index.text(), /fixture/);

  // Regression: treating "/" as a path prefix used to 404 every nested asset
  // with "outside base path", so the page loaded but no module did.
  const asset = await fetch(`http://127.0.0.1:${port}/src/app.js`);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get("content-type") ?? "", /javascript/);

  const missing = await fetch(`http://127.0.0.1:${port}/src/missing.js`);
  assert.equal(missing.status, 404);

  assert.ok(await waitForLog(lines, (line) => /^GET \/src\/app\.js 200 \d+B /.test(line)), "the served request is logged");
  assert.ok(lines.some((line) => /^GET \/src\/missing\.js 404/.test(line)), "failures are logged too");
});

test("--base /repo-name/ keeps the Pages project-site prefix", async (t) => {
  const dir = fixture();
  const { child, port } = await startServer(["--base", "/repo-name/", "--dir", dir]);
  t.after(() => {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  const inside = await fetch(`http://127.0.0.1:${port}/repo-name/src/app.js`);
  assert.equal(inside.status, 200);

  const outside = await fetch(`http://127.0.0.1:${port}/src/app.js`);
  assert.equal(outside.status, 404);
});

test("--quiet silences the access log", async (t) => {
  const dir = fixture();
  const { child, port, lines } = await startServer(["--base", "/", "--dir", dir, "--quiet"]);
  t.after(() => {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  const res = await fetch(`http://127.0.0.1:${port}/src/app.js`);
  assert.equal(res.status, 200);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(lines.filter((line) => line.startsWith("GET ")).length, 0);
});
