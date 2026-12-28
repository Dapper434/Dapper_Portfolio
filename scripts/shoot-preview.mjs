// Captures the picture shown when the site's link is shared (WhatsApp, LinkedIn, X).
// Run: npm run build && npx next start -p 3103, then node scripts/shoot-preview.mjs
//
// It is the open box from the live scene, moved in closer, with the opening's
// own words set large enough to read in a small chat bubble.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import sharp from "sharp";
const out = new URL("../app/opengraph-image.jpg", import.meta.url).pathname;
const url = process.argv[2] ?? "http://127.0.0.1:3103/";
const css = `
  .n-bar,.n-opening,.n-veil,.n-poster,.n-down,.n-jump{display:none!important}
  .n-canvas{transition:none!important; scale:1.3; transform-origin:84% 74%; translate:150px -46px; filter:brightness(1.12)}
  .n-hello{opacity:1!important; animation:none!important; left:72px!important; top:50%!important; max-width:640px!important}
  .n-hello h1{animation:none!important; opacity:1!important; font-size:98px!important; line-height:1!important; font-weight:500!important}
  .n-hello p{font-size:34px!important; line-height:1.4!important; max-width:none!important; width:560px; margin-top:28px!important; color:#F9E8E3!important}
`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(tmpdir() + "/preview-");
const chrome = spawn("chromium", ["--headless=new", "--remote-debugging-port=9379", `--user-data-dir=${profile}`, "--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl-egl", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) { try { ws = new WebSocket((await (await fetch("http://127.0.0.1:9379/json")).json()).find((t) => t.type === "page").webSocketDebuggerUrl); } catch { await sleep(200); } }
await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result); };
const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true })).result?.value;
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 2, mobile: false });
await send("Page.navigate", { url });
await sleep(600);
await run("localStorage.setItem('night-opened','1')"); // straight to the open box
await send("Page.navigate", { url });
await sleep(300);
await run(`document.head.insertAdjacentHTML('beforeend', ${JSON.stringify(`<style>${css}</style>`)})`);
let live = false;
for (let i = 0; i < 1200 && !live; i++) { live = await run("document.documentElement.dataset.live==='whole'"); if (!live) await sleep(50); }
if (live) {
  await run("document.fonts.ready.then(() => 1)");
  await sleep(4000);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  const a = await sharp(Buffer.from(data, "base64")).resize(1200, 630).jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: "4:4:4" }).toFile(out);
  console.log(`${a.width}x${a.height}`, Math.round(a.size / 1024), "KB");
} else console.log("the scene never finished loading, kept the old picture");
chrome.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true }); process.exit(live ? 0 : 1);
