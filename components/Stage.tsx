"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { projects } from "@/lib/content";
import type { NightEngine, NightFrame } from "@/lib/night/NightEngine";
import { Story } from "@/lib/night/story";
import Crest from "./Crest";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

const RING = 2 * Math.PI * 27;
const SEEN = "night-opened";
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const isOpen = () => document.documentElement.dataset.open === "1";

/** Everything between the words and the 3D: the poster, the dial, the clock,
 *  and the fades. It all works before the 3D arrives, and without it. */
export default function Stage() {
  const veil = useRef<HTMLDivElement>(null);
  const arc = useRef<SVGCircleElement>(null);
  const engine = useRef<NightEngine | null>(null);
  const hurry = useRef(false);
  const live = useRef(false);
  const frame = useRef<(f: NightFrame) => void>(() => {});
  const [start, setStart] = useState<{ story: Story; reduced: boolean; opening: boolean } | null>(null);
  const [open, setOpen] = useState(false);

  const finishOpening = useCallback(() => {
    document.documentElement.dataset.open = "1";
    try { localStorage.setItem(SEEN, "1"); } catch { /* private mode */ }
    setOpen(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) root.classList.add("n-flat"); // projects as a plain list
    // someone who has seen it, or who arrives part way down, goes straight in
    if (!isOpen() && (reduced || window.scrollY > 40)) root.dataset.open = "1";
    const story = new Story(projects.length);
    story.measure();

    const cards = Array.from(document.querySelectorAll<HTMLElement>(".n-proj"));
    const picks = Array.from(document.querySelectorAll<HTMLButtonElement>(".n-pick"));
    const secs = Array.from(document.querySelectorAll<HTMLElement>(".n-sec:has(> .n-copy)")).map((el) => ({ el, copy: el.firstElementChild as HTMLElement }));
    const clock = document.getElementById("n-clock");
    let front = -1;
    let shown = "";
    let day = false;

    frame.current = (f) => {
      // 2:00 to 6:00, in the five-minute steps a bedside clock would show
      const m = 120 + Math.round((f.hour * 240) / 5) * 5;
      const text = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} am`;
      if (clock && text !== shown) clock.textContent = shown = text;
      if (day !== f.hour > 0.93) {
        day = !day;
        root.dataset.light = day ? "day" : "night";
      }
      if (veil.current) veil.current.style.opacity = f.veil.toFixed(3);
      // one ring for both waits: the night loading, then the lid giving way
      if (arc.current) arc.current.style.strokeDashoffset = String(RING * (1 - f.load * 0.6 - clamp01(f.intro / 0.7) * 0.4));
      if (f.intro >= 0.7 && !isOpen()) finishOpening();
      if (root.classList.contains("n-flat")) return; // a plain page: nothing fades or moves
      const vh = window.innerHeight;
      for (const s of secs) {
        // the words hold still while their scene plays, and fade at either end
        const r = s.el.getBoundingClientRect();
        const o = clamp01((0.62 - r.top / vh) / 0.42) * clamp01((r.bottom / vh - 0.5) / 0.4);
        s.copy.style.opacity = o.toFixed(3);
      }
      const i = Math.round(f.at);
      const near = 1 - Math.abs(f.at - i) * 2;
      cards.forEach((c, k) => {
        const o = k === i ? clamp01(near * 1.7 - 0.25) : 0;
        c.style.opacity = o.toFixed(3);
        c.style.transform = `translateY(${((i - f.at) * 90).toFixed(1)}px)`;
        c.style.visibility = o > 0.02 ? "visible" : "hidden";
      });
      if (i !== front) {
        front = i;
        picks.forEach((p, k) => p.setAttribute("aria-current", String(k === i)));
      }
    };

    // until the 3D is running, the scroll alone tells the story
    let raf = 0;
    const alone = () => {
      if (live.current) return;
      const s = story.read(window.scrollY);
      if (window.scrollY > 40 && !isOpen()) finishOpening();
      frame.current({ hour: s.hour, veil: s.veil, ring: s.ring, at: story.project(window.scrollY), intro: isOpen() ? 1 : 0, load: 0 });
      raf = requestAnimationFrame(alone);
    };
    alone();

    const jump = (ev: Event) => {
      const i = picks.indexOf(ev.currentTarget as HTMLButtonElement);
      if (i >= 0) window.scrollTo({ top: story.scrollFor(i), behavior: reduced ? "auto" : "smooth" });
    };
    picks.forEach((p) => p.addEventListener("click", jump));
    const ro = new ResizeObserver(story.measure);
    ro.observe(document.body);
    document.fonts?.ready.then(story.measure);
    // the words are on screen: now the 3D can come
    const boot = requestAnimationFrame(() => setStart({ story, reduced, opening: !isOpen() }));

    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(boot);
      ro.disconnect();
      picks.forEach((p) => p.removeEventListener("click", jump));
      root.classList.remove("n-flat", "n-still");
      delete root.dataset.light;
    };
  }, [finishOpening]);

  const hold = (on: boolean) => {
    hurry.current = on;
    if (engine.current) engine.current.hurry = on;
  };
  const skip = () => {
    engine.current?.skip();
    finishOpening();
  };

  return (
    <>
      <div className="n-poster" aria-hidden="true" />
      {start && (
        <Scene
          {...start}
          onEngine={(e) => { engine.current = e; e.hurry = hurry.current; if (isOpen()) e.skip(); }}
          onFrame={(f) => { live.current = true; frame.current(f); }}
          onStage={(s) => { document.documentElement.dataset.live = s; }}
          onFail={(why) => {
            console.warn("[night] WebGL unavailable, showing the page without the scene", why);
            document.documentElement.classList.add("n-flat", "n-still");
            document.querySelectorAll<HTMLElement>(".n-proj, .n-copy").forEach((el) => el.removeAttribute("style"));
            finishOpening();
          }}
        />
      )}
      <div ref={veil} className="n-veil" aria-hidden="true" />

      {!open && (
        <div className="n-opening">
          <button
            type="button"
            className="n-hold"
            onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); hold(true); }}
            onPointerUp={() => hold(false)}
            onPointerCancel={() => hold(false)}
            onKeyDown={(ev) => { if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); hold(true); } }}
            onKeyUp={() => hold(false)}
            onContextMenu={(ev) => ev.preventDefault()}
          >
            <Crest>
              <circle className="n-track" cx="32" cy="32" r="27" />
              <circle ref={arc} className="n-arc" cx="32" cy="32" r="27" strokeDasharray={RING} strokeDashoffset={RING} />
            </Crest>
            hold to open faster
          </button>
          <button type="button" className="n-skip" onClick={skip}>skip</button>
        </div>
      )}
    </>
  );
}
