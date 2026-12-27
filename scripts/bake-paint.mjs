// Paints the box woods, leaves, trees and skyline once, in a headless browser,
// and saves them to public/paint. Run: node scripts/bake-paint.mjs
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import sharp from "sharp";
const here = (p) => new URL(p, import.meta.url);
const out = here("../public/paint/").pathname;
mkdirSync(out + "s", { recursive: true });
const code = ["../lib/night/palette.ts", "../lib/night/rng.ts", "./paint.ts"].map((f) =>
  stripTypeScriptTypes(readFileSync(here(f), "utf8")).replace(/^import .*$/gm, "").replace(/^export /gm, "")).join("\n");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(tmpdir() + "/paint-");
const chrome = spawn("chromium", ["--headless=new", "--remote-debugging-port=9378", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) { try { ws = new WebSocket((await (await fetch("http://127.0.0.1:9378/json")).json()).find((t) => t.type === "page").webSocketDebuggerUrl); } catch { await sleep(200); } }
await new Promise((r) => (ws.onopen = r));
const result = await new Promise((r) => {
  ws.onmessage = (m) => r(JSON.parse(m.data).result);
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { awaitPromise: true, returnByValue: true, expression: `(async()=>{${code}
    const res = {};
    for (const [n, f] of Object.entries(painters)) { const b = await f().convertToBlob({ type: "image/png" }); res[n] = await new Promise((k) => { const q = new FileReader(); q.onload = () => k(q.result); q.readAsDataURL(b); }); }
    return res; })()` } }));
});
if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description);
for (const [name, url] of Object.entries(result.result.value)) {
  const img = Buffer.from(url.split(",")[1], "base64"), { width } = await sharp(img).metadata();
  const how = /circular|striped|leaf/.test(name) ? { lossless: true } : { quality: name === "yosegi" ? 74 : 78, alphaQuality: 90, effort: 6 };
  const big = await sharp(img).webp(how).toFile(`${out}${name}.webp`);
  const small = await sharp(img).resize(width > 256 ? width / 2 : width).webp(how).toFile(`${out}s/${name}.webp`);
  console.log(name, big.size >> 10, "KB, phone", small.size >> 10, "KB");
}
chrome.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true }); process.exit(0);
