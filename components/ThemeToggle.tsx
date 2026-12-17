"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

/** a pixel sun and a pixel moon, drawn on the same 6×6 grid as the icons */
function Glyph({ theme }: { theme: Theme }) {
  return theme === "dark" ? (
    // in dark mode, offer the sun
    <svg viewBox="0 0 6 6" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="2" width="2" height="2" fill="currentColor" />
      <rect x="2.5" y="0" width="1" height="1" fill="currentColor" />
      <rect x="2.5" y="5" width="1" height="1" fill="currentColor" />
      <rect x="0" y="2.5" width="1" height="1" fill="currentColor" />
      <rect x="5" y="2.5" width="1" height="1" fill="currentColor" />
    </svg>
  ) : (
    // in light mode, offer the moon
    <svg viewBox="0 0 6 6" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="1" y="0" width="3" height="1" fill="currentColor" />
      <rect x="0" y="1" width="2" height="4" fill="currentColor" />
      <rect x="1" y="5" width="3" height="1" fill="currentColor" />
      <rect x="2" y="4" width="3" height="1" fill="currentColor" />
    </svg>
  );
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    // the inline script in the layout has already picked the theme before paint
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    // with no saved choice, follow the system if it changes
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystem = (e: MediaQueryListEvent) => {
      let saved: string | null = null;
      try { saved = localStorage.getItem("theme"); } catch { /* private mode */ }
      if (saved) return;
      apply(e.matches ? "dark" : "light");
    };
    mq.addEventListener("change", onSystem);
    return () => mq.removeEventListener("change", onSystem);
  }, []);

  function apply(next: Theme) {
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#16120E" : "#F5F0E3");
    window.dispatchEvent(new Event("themechange"));
    setTheme(next);
  }

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", next); } catch { /* private mode */ }
    apply(next);
  };

  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label={label} title={label}>
      <Glyph theme={theme} />
      <span className="long">{theme === "dark" ? "light" : "dark"}</span>
    </button>
  );
}
