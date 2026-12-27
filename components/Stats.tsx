"use client";
import { useEffect, useRef } from "react";
import type { NightEngine } from "@/lib/night/NightEngine";

const PARTS = ["gate", "enter", "inside", "about", "work", "toolkit", "resume", "contact"];

/** Live numbers for testing on real devices: open the page with ?stats. At the
 *  end of the page it adds up each scene, so one screenshot tells the whole
 *  story. ?stats=light also measures brightness, which slows a phone down. */
export default function Stats({ engine }: { engine: () => NightEngine | null }) {
  const out = useRef<HTMLPreElement>(null);
  const get = useRef(engine);
  useEffect(() => {
    const light = new URLSearchParams(location.search).get("stats") === "light";
    const sums = new Map<string, { frames: number; ms: number; worst: number }>();
    let from = performance.now(), was: NightEngine | null = null;
    const timer = setInterval(() => {
      const e = get.current(), now = performance.now(), ms = now - from;
      from = now;
      if (!out.current) return;
      if (!e) { out.current.textContent = "3D not running"; return; }
      const { frames, worst } = e.paced;
      Object.assign(e.paced, { frames: 0, worst: 0 });
      if (e !== was) { was = e; return; } // the first second is only loading
      const mid = innerHeight / 2;
      const part = PARTS.find((id) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r && r.top <= mid && r.bottom > mid; });
      if (part && !document.hidden && ms < 1500) {
        const s = sums.get(part) ?? { frames: 0, ms: 0, worst: 0 };
        sums.set(part, { frames: s.frames + frames, ms: s.ms + ms, worst: Math.max(s.worst, worst) });
      }
      const fps = ((frames * 1000) / ms).toFixed(0);
      const end = scrollY + innerHeight > document.documentElement.scrollHeight - 40;
      out.current.textContent = `${fps} fps  ${worst.toFixed(0)} ms\n${e.info(light)}` + (end
        ? `\n${innerWidth}x${innerHeight} @${devicePixelRatio}\n${e.gpu()}\n` + [...sums].map(([k, s]) => `${k.padEnd(8)}${((s.frames * 1000) / s.ms).toFixed(0).padStart(3)} fps ${s.worst.toFixed(0)}ms`).join("\n")
        : "");
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  return <pre ref={out} className="n-stats" aria-hidden="true" />;
}
