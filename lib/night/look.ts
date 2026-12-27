import * as THREE from "three";

// The scene's colours come from the page's own CSS variables (:root in
// globals.css), so there is one place to change them. These are the fallbacks.
const NAMES = {
  base: ["--city-base", "#131F1D"], // green-black, nudged slightly blue
  street: ["--city-street", "#C98A4B"], // muted sodium amber
  accent: ["--city-accent", "#3E8F8A"], // muted teal: signs and distant towers
  edge: ["--frame-edge", "#FF5277"], // the project frames and the dial, nothing else
  rim: ["--frame-rim", "#2F6F6B"], // the light behind each frame
} as const;
export type Colours = Record<keyof typeof NAMES, THREE.Color>;

export function cityColours(): Colours {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(NAMES).map(([k, [name, spare]]) => {
    const v = css.getPropertyValue(name).trim();
    return [k, new THREE.Color(/^#[0-9a-f]{6}$/i.test(v) ? v : spare)];
  })) as Colours;
}

/** relative luminance, as a screen shows it: 0 black, 1 white */
export const luminance = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** How the city keeps out of the way of the projects. Change these by eye. */
export const LOOK = {
  /** the brightest thing in the city, as a share of the pink edge's luminance */
  ceiling: 0.62,
  /** how far the city's lights dip while a project is in front */
  duck: 0.35,
  /** the dark behind a project that is in front */
  shade: 0.22,
  /** the teal light behind a frame */
  rim: 0.4,
};
