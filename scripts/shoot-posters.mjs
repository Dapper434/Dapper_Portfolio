// Captures the first-paint posters from the running site itself.
// Run: npm run build && npx next start -p 3102, then node scripts/shoot-posters.mjs
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import sharp from "sharp";
const out = new URL("../public/poster/", import.meta.url).pathname;
const url = process.argv[2] ?? "http://127.0.0.1:3102/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(tmpdir() + "/poster-");
const chrome = spawn("chromium", ["--headless=new", "--remote-debugging-port=9377", `--user-data-dir=${profile}`, "--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl-egl", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) { try { ws = new WebSocket((await (await fetch("http://127.0.0.1:9377/json")).json()).find((t) => t.type === "page").webSocketDebuggerUrl); } catch { await sleep(200); } }
await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result); };
const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => (await send("Runtime.evaluate", { expression })).result?.value;
for (const [name, width, height, w] of [["", 1600, 1000, 1600], ["-tall", 390, 844, 640]]) for (const shot of ["dial", "gate"]) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1.5, mobile: false });
  await send("Page.navigate", { url });
  await sleep(600);
  await run(`localStorage.${shot === "dial" ? "removeItem('night-opened')" : "setItem('night-opened','1')"}`);
  await send("Page.navigate", { url });
  await sleep(200);
  await run(`document.head.insertAdjacentHTML('beforeend','<style>.n-bar,main,.n-opening,.n-veil,.n-poster{visibility:hidden!important}.n-canvas{transition:none!important}</style>')`);
  for (let i = 0; i < 400; i++) { if (await run(`document.documentElement.dataset.live==='${shot === "dial" ? "dial" : "whole"}'`)) break; await sleep(25); }
  await sleep(shot === "dial" ? 60 : 2500);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  const { size } = await sharp(Buffer.from(data, "base64")).resize(w).webp({ quality: name ? 42 : 52, effort: 6 }).toFile(`${out}${shot}${name}.webp`);
  console.log(shot + name, Math.round(size / 1024), "KB");
}
chrome.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true }); process.exit(0);
