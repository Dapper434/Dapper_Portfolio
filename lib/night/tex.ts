import * as THREE from "three";

export type Painted = "wood" | "yosegi" | "circular" | "striped" | "shadow" | "leaf" | "acacia" | "skyline";
export type Tex = Record<Painted, THREE.Texture>;
type Look = { colour?: boolean; wrap?: boolean; aniso?: number };

function dress<T extends THREE.Texture>(t: T, { colour = true, wrap = false, aniso = 1 }: Look) {
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
const bitmap = (b: ImageBitmap, look: Look) => {
  const t = new THREE.Texture(b);
  t.flipY = false; // already turned over while decoding
  return dress(t, look);
};

const LOOK: Record<Painted, Look> = {
  wood: { wrap: true, aniso: 8 }, yosegi: { wrap: true, aniso: 8 }, circular: { colour: false, aniso: 8 }, striped: { colour: false, wrap: true, aniso: 8 },
  shadow: {}, leaf: { aniso: 4 }, acacia: { aniso: 4 }, skyline: { aniso: 4 },
};

/** a baked sheet, fetched and decoded off the main thread */
export async function sheet(url: string, look: Look) {
  const blob = await (await fetch(url)).blob();
  return bitmap(await createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }), look);
}

/** the box's woods, the leaves and trees: painted by scripts/bake-paint.mjs */
export async function paintAll(small: boolean) {
  const names = Object.keys(LOOK) as Painted[];
  const all = await Promise.all(names.map((n) => sheet(`/paint/${small ? "s/" : ""}${n}.webp`, LOOK[n])));
  return Object.fromEntries(names.map((n, i) => [n, all[i]])) as Tex;
}

export type Sheets = Record<"bark" | "barkN" | "floor" | "floorN" | "fern" | "fernN" | "spray" | "sorrel" | "moss", Promise<THREE.Texture>>;
/** start every download at once; whoever needs a sheet waits for that one only */
export function forestSheets(small: boolean): Sheets {
  const dir = small ? "/forest/s/" : "/forest/";
  const get = (n: string, look: Look) => sheet(`${dir}${n}.webp`, look);
  const wrap = true;
  return {
    floor: get("floor", { wrap, aniso: 4 }), moss: get("moss", { wrap }), floorN: get("floor-n", { colour: false, wrap, aniso: 4 }),
    bark: get("bark", { wrap }), barkN: get("bark-n", { colour: false, wrap }), fern: get("fern", {}), fernN: get("fern-n", { colour: false }),
    spray: get("spray", { wrap }), sorrel: get("sorrel", {}),
  };
}
