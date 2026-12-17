"use client";
import { useEffect, useRef } from "react";

// Pixel cursor trail from the original site. Dots snap to the page's 4px
// grid so the motion reads as bitmap rather than as a particle system.
export default function PixelTrail() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const GRID = 4;
    const LIFE = 900;
    let w = 0;
    let h = 0;
    let pts: { x: number; y: number; born: number; size: number }[] = [];
    let raf = 0;
    const last = { x: NaN, y: NaN };

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const tick = (now: number) => {
      ctx.clearRect(0, 0, w, h);
      pts = pts.filter((p) => now - p.born < LIFE);
      for (const p of pts) {
        ctx.globalAlpha = (1 - (now - p.born) / LIFE) * 0.32;
        ctx.fillStyle = "#D9502E";
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      raf = pts.length ? requestAnimationFrame(tick) : 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const x = Math.round(e.clientX / GRID) * GRID;
      const y = Math.round(e.clientY / GRID) * GRID;
      if (!Number.isNaN(last.x)) {
        const dx = x - last.x;
        const dy = y - last.y;
        if (dx * dx + dy * dy < 900) return;
      }
      last.x = x;
      last.y = y;
      if (pts.length > 26) pts.shift();
      pts.push({ x, y, born: performance.now(), size: Math.random() < 0.3 ? 8 : 4 });
      if (!raf) raf = requestAnimationFrame(tick);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
    };
  }, []);

  return <canvas id="pixel-trail" ref={ref} aria-hidden="true" />;
}
