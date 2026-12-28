// Recaptures the five live projects for the screens and the project list.
// Run: node scripts/shoot-projects.mjs [name ...]
//
//   name.webp            2560x1280  the screen in front, and next/image's source
//   name-far.webp         800x400   the screens further round the ring
//   name-phone.webp      1600x800   the same site in a narrower window, so its
//   name-phone-far.webp   640x320   words are still readable on a phone
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import sharp from "sharp";
// how wide a browser window each site is captured in: [laptop, phone]
const SITES = {
  exodus: ["https://the-exodus-delta.vercel.app/", 1130, 1030],
  clinvia: ["https://clinvia-indol.vercel.app/", 1280, 800],
  sokocredit: ["https://soko-credit-client.vercel.app/", 940, 880],
  sokolink: ["https://sokolink-frontend.vercel.app/", 1200, 1030],
  caelum: ["https://caelum-facility.vercel.app/", 1200, 1030],
};
const out = new URL("../public/projects/", import.meta.url).pathname;
const only = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(tmpdir() + "/projects-");
const chrome = spawn("chromium", ["--headless=new", "--remote-debugging-port=9378", `--user-data-dir=${profile}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) { try { ws = new WebSocket((await (await fetch("http://127.0.0.1:9378/json")).json()).find((t) => t.type === "page").webSocketDebuggerUrl); } catch { await sleep(200); } }
await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result); };
const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true })).result?.value;
for (const [name, [url, ...wide]] of Object.entries(SITES)) {
  if (only.length && !only.includes(name)) continue;
  for (const [i, w] of wide.entries()) {
    const px = i ? 1600 : 2560;
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: w / 2, deviceScaleFactor: px / w, mobile: false });
    await send("Page.navigate", { url });
    // the free servers behind these can take a minute to wake
    let up = false;
    for (let n = 0; n < 90 && !up; n++) { await sleep(1000); up = await run("(t => t.length > 40 && !/^loading/i.test(t))(document.body?.innerText.trim() ?? '')"); }
    if (!up) { console.log(name, "never finished loading, kept the old picture"); continue; }
    await run("document.fonts.ready.then(() => 1)");
    await sleep(3500);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const pic = sharp(Buffer.from(data, "base64")), base = out + name + (i ? "-phone" : "");
    const a = await pic.clone().resize(px, px / 2).webp({ quality: 90, effort: 6, smartSubsample: true }).toFile(base + ".webp");
    const b = await pic.clone().resize(i ? 640 : 800).webp({ quality: 86, effort: 6, smartSubsample: true }).toFile(base + "-far.webp");
    console.log(name, i ? "phone" : "laptop", `window ${w}px`, `${a.width}x${a.height} ${(a.size / 1024) | 0} KB, far ${b.width}x${b.height} ${(b.size / 1024) | 0} KB`);
  }
}
chrome.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true }); process.exit(0);
