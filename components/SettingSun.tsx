"use client";
import { useEffect, useRef } from "react";

// Mockup: the hero's persimmon sun sets as you scroll. It sinks toward a
// pixel horizon and slips behind it just as the puzzle box rises in, so the
// box takes the sun's place.
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export default function SettingSun() {
  const wrap = useRef<HTMLDivElement>(null);
  const sun = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const update = () => {
      raf = 0;
      const target = document.getElementById("work-intro");
      if (!target || !sun.current || !wrap.current || !line.current) return;
      // 0 at the top of the page, 1 when the projects heading reaches mid-screen
      const end = target.offsetTop - innerHeight * 0.5;
      const p = clamp01(scrollY / Math.max(1, end));
      const sink = smooth(0.08, 1, p);
      const horizon = wrap.current.clientHeight;
      const start = sun.current.offsetTop;
      // travel from its resting spot to fully below the horizon
      const travel = horizon - start + 8;
      sun.current.style.transform = reduced ? "" : `translate3d(0, ${(sink * travel).toFixed(1)}px, 0) scale(${(1 + sink * 0.12).toFixed(3)})`;
      sun.current.style.setProperty("--set", sink.toFixed(3));
      line.current.style.opacity = (smooth(0.15, 0.5, p) * (1 - smooth(0.88, 1.02, p))).toFixed(3);
      line.current.style.transform = `scaleX(${smooth(0.15, 0.6, p).toFixed(3)})`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, []);

  return (
    <div className="sunset" aria-hidden="true">
      <div ref={wrap} className="sunset-sky">
        <div ref={sun} className="sunset-sun dither-shu" />
      </div>
      <div ref={line} className="sunset-horizon" />
    </div>
  );
}
