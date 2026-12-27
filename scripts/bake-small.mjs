// Half-size forest sheets for phones. Run after bake-forest.mjs.
import sharp from "sharp";
import { mkdirSync, readdirSync, statSync } from "node:fs";
const dir = new URL("../public/forest/", import.meta.url).pathname;
mkdirSync(dir + "s", { recursive: true });
for (const f of readdirSync(dir).filter((n) => n.endsWith(".webp"))) {
  const img = sharp(dir + f), { width } = await img.metadata();
  await img.resize(Math.round(width / 2)).webp({ quality: f.includes("-n") ? 62 : 68, alphaQuality: 80, effort: 6 }).toFile(dir + "s/" + f);
  console.log(f, Math.round(statSync(dir + f).size / 1024), "->", Math.round(statSync(dir + "s/" + f).size / 1024), "KB");
}
