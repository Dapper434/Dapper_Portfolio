"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { projects } from "@/lib/content";
import { flags } from "@/lib/flags";
import { game } from "@/lib/game";
import type { NightEngine, NightFrame } from "@/lib/night/NightEngine";
import { Story } from "@/lib/night/story";
import Crest from "./Crest";
import Dial from "./Dial";
import Toasts from "./Toasts";

const Scene = dynamic(() => import("./Scene"), { ssr: false });
const Stats = dynamic(() => import("./Stats"), { ssr: false });

const RING = 2 * Math.PI * 27;
const SEEN = "night-opened";
const LOOK = 1200; // ms in front of a project before it counts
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
  const alone = useRef<() => void>(() => {});
  const plain = useRef<() => void>(() => {});
  const failed = useRef(false);
  const [start, setStart] = useState<{ story: Story; reduced: boolean; opening: boolean; stats: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [lock, setLock] = useState(false);
  const [life, setLife] = useState(0); // goes up when the graphics have to start again

  const finishOpening = useCallback(() => {
    document.documentElement.dataset.open = "1";
    try { localStorage.setItem(SEEN, "1"); } catch { /* private mode */ }
    setOpen(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // someone who has seen it, or who arrives part way down, goes straight in
    if (!isOpen() && (reduced || window.scrollY > 40)) root.dataset.open = "1";
    game.resume();
    const story = new Story(projects.length);

    const work = document.getElementById("work")!;
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".n-proj"));
    const picks = Array.from(document.querySelectorAll<HTMLButtonElement>(".n-pick"));
    const secs = Array.from(document.querySelectorAll<HTMLElement>(".n-sec:has(> .n-copy)")).map((el) => ({ el, copy: el.firstElementChild as HTMLElement, top: 0, end: 0 }));
    const clock = document.getElementById("n-clock");
    const bar = document.querySelector<HTMLElement>(".n-bar")!;
    const paper = document.querySelector<HTMLElement>(".n-paper")!;
    const row = document.querySelector<HTMLElement>(".n-picks")!;
    // Where everything is, measured once per layout. Asking the browser on every
    // frame, between writes, makes it lay the page out again each time.
    const at = { bar: 0, paper: 0, work: 0, end: 0 };
    const measure = () => {
      const y = window.scrollY, spot = (el: HTMLElement) => el.getBoundingClientRect();
      for (const s of secs) { const r = spot(s.el); s.top = r.top + y; s.end = r.bottom + y; }
      const w = spot(work);
      Object.assign(at, { bar: bar.offsetHeight, paper: spot(paper).top + y, work: w.top + y, end: w.bottom + y });
      story.measure();
    };
    // write a style only when it changes
    const last = new Map<HTMLElement, Record<string, string>>();
    const put = (el: HTMLElement, k: "opacity" | "transform" | "pointerEvents" | "zIndex", v: string) => {
      let was = last.get(el);
      if (!was) last.set(el, (was = {}));
      if (was[k] !== v) el.style[k] = was[k] = v;
    };
    let front = -1;
    let since = 0;
    let shown = "";
    let day = false;

    // Projects as a plain list: when motion is unwelcome, when there is no
    // WebGL, and on screens too short to hold a whole project at once.
    plain.current = () => {
      const flat = reduced || failed.current || window.innerHeight < 440;
      if (flat === root.classList.contains("n-flat")) return;
      root.classList.toggle("n-flat", flat);
      [...cards, ...secs.map((s) => s.copy), paper, row].forEach((el) => el.removeAttribute("style"));
      last.clear();
      front = -1;
      measure();
    };
    plain.current();
    measure();

    frame.current = (f) => {
      // 2:00 to 6:00, in the five-minute steps a bedside clock would show
      const m = 120 + Math.round((f.hour * 240) / 5) * 5;
      const text = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} am`;
      if (clock && text !== shown) clock.textContent = shown = text;
      if (day !== f.hour > 0.93) {
        day = !day;
        root.dataset.light = day ? "day" : "night";
      }
      if (veil.current) {
        veil.current.style.opacity = f.veil.toFixed(3);
        veil.current.style.setProperty("--ring", f.ring.toFixed(2)); // keeps the shade off the project screens
      }
      // one ring for both waits: the night loading, then the lid giving way
      if (arc.current) arc.current.style.strokeDashoffset = String(RING * (1 - f.load * 0.6 - clamp01(f.intro / 0.7) * 0.4));
      if (f.intro >= 0.7 && !isOpen()) finishOpening();
      if (root.classList.contains("n-flat")) return; // a plain page: nothing fades or moves
      const vh = window.innerHeight, y = window.scrollY;
      for (const s of secs) {
        // the words hold still while their scene plays, and fade at either end
        const o = clamp01((0.62 - (s.top - y) / vh) / 0.42) * clamp01(((s.end - y) / vh - 0.5) / 0.4);
        put(s.copy, "opacity", o.toFixed(3));
      }
      // the card goes before it can slide under the menu
      put(paper, "opacity", clamp01((at.paper - y - at.bar + 6) / 70).toFixed(3));
      // the last project leaves with its picture still behind it: fade the words, not over it
      const stay = clamp01(((at.end - y) / vh - 0.8) / 0.2);
      put(row, "opacity", stay.toFixed(3));
      const i = Math.round(f.at);
      const near = 1 - Math.abs(f.at - i) * 2;
      cards.forEach((c, k) => {
        // faded, not hidden: the keyboard and screen readers still reach all five
        const o = k === i ? clamp01(near * 2.4 - 0.25) * stay : 0;
        put(c, "opacity", o.toFixed(3));
        put(c, "transform", `translate3d(0, ${((i - f.at) * 90).toFixed(2)}px, 0)`);
        put(c, "pointerEvents", o > 0.5 ? "auto" : "none");
        put(c, "zIndex", o > 0.02 ? "1" : "0");
      });
      const now = performance.now();
      if (i !== front) {
        front = i;
        since = now;
        picks.forEach((p, k) => p.setAttribute("aria-current", String(k === i)));
        // on a phone the row is wider than the screen: keep the current one in sight
        if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: picks[i].offsetLeft - (row.clientWidth - picks[i].offsetWidth) / 2, behavior: reduced ? "auto" : "smooth" });
      }
      if (near < 0.6 || at.work - y > vh * 0.15 || at.end - y < vh * 0.9) since = now;
      else if (now - since > LOOK) game.visit(i);
    };

    // until the 3D is running, the scroll alone tells the story
    let raf = 0;
    alone.current = () => {
      if (live.current) return;
      const s = story.read(window.scrollY);
      if (window.scrollY > 40 && !isOpen()) finishOpening();
      frame.current({ hour: s.hour, veil: s.veil, ring: s.ring, at: story.project(window.scrollY), intro: isOpen() ? 1 : 0, load: 0 });
      raf = requestAnimationFrame(alone.current);
    };
    alone.current();

    // in the plain list a project counts when it crosses the middle of the screen
    const looks = new Map<Element, ReturnType<typeof setTimeout>>();
    const seen = new IntersectionObserver((all) => all.forEach((e) => {
      clearTimeout(looks.get(e.target));
      if (e.isIntersecting && root.classList.contains("n-flat")) looks.set(e.target, setTimeout(() => game.visit(cards.indexOf(e.target as HTMLElement)), LOOK));
    }), { rootMargin: "-45% 0px -45% 0px" });
    cards.forEach((c) => seen.observe(c));

    const glide = (top: number) => window.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
    const jump = (ev: Event) => {
      const i = picks.indexOf(ev.currentTarget as HTMLButtonElement);
      if (i >= 0) glide(story.scrollFor(i));
    };
    picks.forEach((p) => p.addEventListener("click", jump));
    // tabbing onto something faded out brings its scene to the visitor
    const focus = (ev: FocusEvent) => {
      const el = ev.target as HTMLElement;
      if (root.classList.contains("n-flat") || !el.matches(":focus-visible")) return;
      const k = cards.findIndex((c) => c.contains(el));
      if (k >= 0) return void (Math.abs(story.project(window.scrollY) - k) > 0.05 && glide(story.scrollFor(k)));
      if (paper.contains(el)) return void (Number(paper.style.opacity) < 0.95 && glide(paper.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2));
      const s = secs.find((x) => x.copy.contains(el));
      if (s && Number(s.copy.style.opacity) < 0.95) glide(s.el.offsetTop + (s.el.offsetHeight - window.innerHeight) / 2);
    };
    document.addEventListener("focusin", focus);

    const size = () => { plain.current(); measure(); };
    const ro = new ResizeObserver(size);
    ro.observe(document.body);
    window.addEventListener("resize", size);
    document.fonts?.ready.then(measure);
    const news = game.subscribe(() => { if (engine.current) engine.current.drawer = game.all(); });
    // the words are on screen: now the 3D can come
    const boot = requestAnimationFrame(() => setStart({ story, reduced, opening: !isOpen(), stats: flags().stats }));

    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(boot);
      ro.disconnect();
      seen.disconnect();
      looks.forEach((t) => clearTimeout(t));
      news();
      window.removeEventListener("resize", size);
      document.removeEventListener("focusin", focus);
      picks.forEach((p) => p.removeEventListener("click", jump));
      root.classList.remove("n-flat", "n-still");
      delete root.dataset.light;
    };
  }, [finishOpening]);

  const solve = (on: boolean) => {
    setLock(on);
    if (engine.current) engine.current.paused = on;
  };
  const hold = (on: boolean) => {
    if (on) solve(false);
    hurry.current = on;
    if (engine.current) engine.current.hurry = on;
  };
  const skip = () => {
    engine.current?.skip();
    finishOpening();
  };
  const turn = useCallback((a: number) => { if (engine.current) engine.current.dialAt = a; }, []);
  const solved = useCallback(() => {
    game.say("Combination cracked", "Most people just hold the button");
    setLock(false);
    if (engine.current) Object.assign(engine.current, { paused: false, hurry: true });
    else finishOpening();
  }, [finishOpening]);
  const secret = useCallback(() => {
    game.say("Good game", engine.current ? "The city windows have something to say" : "You still know the code");
    engine.current?.cheer();
  }, []);

  const giveUp = (why: unknown) => {
    console.warn("[night] WebGL unavailable, showing the page without the scene", why);
    failed.current = true;
    document.documentElement.classList.add("n-still");
    plain.current();
    finishOpening();
  };
  // the graphics driver dropped us: poster up, the page carries on, then try again
  const lost = () => {
    engine.current = null;
    live.current = false;
    delete document.documentElement.dataset.live;
    finishOpening();
    alone.current();
    if (life >= 2) giveUp("the graphics context keeps being lost");
    else setTimeout(() => setLife((n) => n + 1), 1200);
  };

  return (
    <>
      <div className="n-poster" aria-hidden="true" />
      {start && (
        <Scene
          key={life}
          story={start.story}
          reduced={start.reduced}
          opening={start.opening && life === 0}
          onEngine={(e) => {
            engine.current = e;
            if (start.stats) Object.assign(window, { night: e }); // test builds: for measuring
            Object.assign(e, { hurry: hurry.current, paused: lock, drawer: game.all() });
            if (isOpen()) e.skip();
          }}
          onFrame={(f) => { live.current = true; frame.current(f); }}
          onStage={(s) => { document.documentElement.dataset.live = s; }}
          onLost={lost}
          onFail={giveUp}
        />
      )}
      {start?.stats && <Stats engine={() => engine.current} />}
      <div ref={veil} className="n-veil" aria-hidden="true" />

      {!open && (
        <div className="n-opening">
          {lock && <Dial onTurn={turn} onSolved={solved} />}
          <div className="n-choices">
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
            {!lock && <button type="button" className="n-skip" onClick={() => solve(true)}>crack the lock</button>}
            <button type="button" className="n-skip" onClick={skip}>skip</button>
          </div>
        </div>
      )}
      <Toasts onSecret={secret} />
    </>
  );
}
