"use client";
import { useEffect, useRef } from "react";

/** Live numbers for testing on real devices: open the page with ?stats */
export default function Stats({ read }: { read: () => string | undefined }) {
  const out = useRef<HTMLPreElement>(null);
  const get = useRef(read);
  useEffect(() => {
    let raf = 0, n = 0, worst = 0, from = performance.now(), last = from;
    const tick = (now: number) => {
      n++;
      worst = Math.max(worst, now - last);
      last = now;
      if (now - from >= 1000) {
        if (out.current) out.current.textContent = `${((n * 1000) / (now - from)).toFixed(0)} fps, slowest frame ${worst.toFixed(0)} ms\n${get.current() ?? "3D not running"}\nscreen ${innerWidth}x${innerHeight} @${devicePixelRatio}`;
        n = worst = 0;
        from = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <pre ref={out} className="n-stats" aria-hidden="true" />;
}
