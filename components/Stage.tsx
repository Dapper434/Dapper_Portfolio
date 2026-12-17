"use client";
import { useEffect, useRef, useState } from "react";
import { projects } from "@/lib/content";
import type { Engine, FrameInfo } from "@/lib/engine/Engine";

const HOLD_SECONDS = 1.4;
const STAY_OPEN_MS = 2500;
const RING = 2 * Math.PI * 10;

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/**
 * The fixed canvas behind the page, the labels that follow the panels,
 * and the hold-to-open, sound and blueprint controls.
 */
export default function Stage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const labelRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const lineRefs = useRef<(SVGLineElement | null)[]>([]);
  const dotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const ringRef = useRef<SVGCircleElement>(null);
  const holdState = useRef({ down: false, p: 0, openUntil: 0, done: false });

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [blueprint, setBlueprint] = useState(false);
  const [opened, setOpened] = useState(false);

  // ---- the engine ----
  useEffect(() => {
    let cancelled = false;
    let engine: Engine | null = null;
    const canvas = canvasRef.current;
    if (!canvas) return;

    (async () => {
      try {
        const { Engine } = await import("@/lib/engine/Engine");
        if (cancelled) return;
        engine = new Engine(canvas);
        engine.onFrame = placeCallouts;
        engine.onQuality = (q) => console.info(`[box] quality: ${q}`);
        engineRef.current = engine;
        await engine.init();
        if (cancelled) return;
        setReady(true);
        // fonts change the page height, and with it every cue's scroll position
        document.fonts?.ready.then(() => engine?.measure());
      } catch (err) {
        console.warn("[box] WebGL unavailable, showing the page without the box", err);
        if (!cancelled) setFailed(true);
      }
    })();

    const ro = new ResizeObserver(() => engineRef.current?.measure());
    ro.observe(document.body);

    return () => {
      cancelled = true;
      ro.disconnect();
      engine?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- scroll-driven text reveals and the hold, on one loop ----
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!reduced) document.documentElement.classList.add("js-reveal");
    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      if (!reduced) {
        const vh = window.innerHeight;
        for (const el of els) {
          const top = el.getBoundingClientRect().top;
          const p = clamp01((vh * 1.0 - top) / (vh * 0.14));
          el.style.opacity = String(p);
          el.style.transform = p >= 1 ? "" : `translateY(${((1 - p) * 12).toFixed(1)}px)`;
        }
      }

      const h = holdState.current;
      if (h.down) h.p = clamp01(h.p + dt / HOLD_SECONDS);
      else if (now < h.openUntil) h.p = 1;
      else h.p = clamp01(h.p - dt / 0.7);
      if (h.p >= 1 && !h.done) {
        h.done = true;
        h.openUntil = now + STAY_OPEN_MS;
        engineRef.current?.sound.chime();
        setOpened(true);
      }
      if (h.done && h.p < 0.05 && !h.down) {
        h.done = false;
        setOpened(false);
      }
      if (h.down && h.done) h.openUntil = now + STAY_OPEN_MS;
      if (engineRef.current) engineRef.current.hold = easeInOut(h.p);
      if (ringRef.current) ringRef.current.style.strokeDashoffset = String(RING * (1 - h.p));
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      document.documentElement.classList.remove("js-reveal");
      for (const el of els) {
        el.style.opacity = "";
        el.style.transform = "";
      }
    };
  }, []);

  // ---- callouts: two columns either side of the box, with leader lines ----
  function placeCallouts(f: FrameInfo) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const narrow = W < 920;
    const vis = clamp01((f.callouts - 0.4) / 0.4);

    // how far the panels reach either side of the box's centre
    // left-hand labels stay clear of the copy column
    const card = document.querySelector(".step .proj");
    const minLeft = narrow || !card ? 12 : card.getBoundingClientRect().right + 20;
    // how far the panels reach either side of the box's centre
    let reachL = 40;
    let reachR = 40;
    for (const a of f.anchors) {
      if (a.x < f.cx) reachL = Math.max(reachL, f.cx - a.x);
      else reachR = Math.max(reachR, a.x - f.cx);
    }

    const sides: { a: FrameInfo["anchors"][number]; i: number; left: boolean }[] = f.anchors.map((a, i) => ({
      a,
      i,
      left: a.x < f.cx,
    }));
    for (const left of [true, false]) {
      const col = sides.filter((s) => s.left === left).sort((m, n) => m.a.y - n.a.y);
      let prev = -Infinity;
      for (const { a, i } of col) {
        const label = labelRefs.current[i];
        const line = lineRefs.current[i];
        const dot = dotRefs.current[i];
        if (!label || !line || !dot) continue;
        const o = vis * clamp01((a.t - 0.35) / 0.3);
        const w = label.offsetWidth;
        const lh = label.offsetHeight;
        let x: number;
        let y: number;
        let lx: number;
        if (narrow) {
          // phones: a numbered marker on the panel itself
          x = a.x - w / 2;
          y = a.y - lh / 2;
          lx = a.x;
        } else {
          y = Math.max(a.y - lh / 2, prev + 8);
          prev = y + lh;
          x = left ? f.cx - reachL - 36 - w : f.cx + reachR + 36;
          x = Math.min(Math.max(x, left ? minLeft : 12), W - w - 12);
          lx = left ? x + w : x;
        }
        y = Math.min(Math.max(y, 12), H - lh - 12);
        label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        label.style.opacity = o.toFixed(3);
        label.style.pointerEvents = o > 0.6 ? "auto" : "none";
        label.tabIndex = o > 0.6 ? 0 : -1;
        const showLine = !narrow && o > 0.01;
        line.style.opacity = showLine ? o.toFixed(3) : "0";
        dot.style.opacity = showLine ? o.toFixed(3) : "0";
        line.setAttribute("x1", lx.toFixed(1));
        line.setAttribute("y1", (y + lh / 2).toFixed(1));
        line.setAttribute("x2", a.x.toFixed(1));
        line.setAttribute("y2", a.y.toFixed(1));
        dot.setAttribute("cx", a.x.toFixed(1));
        dot.setAttribute("cy", a.y.toFixed(1));
      }
    }
  }

  // ---- hold to open ----
  const startHold = () => {
    const e = engineRef.current;
    if (!e) return;
    // the hold is the gesture browsers want before sound or tilt
    e.sound.enable();
    e.sound.muted = false;
    setSoundOn(true);
    void e.enableTilt();
    holdState.current.down = true;
  };
  const endHold = () => {
    engineRef.current?.sound.enable(); // touch only unlocks audio on release
    holdState.current.down = false;
  };

  const toggleSound = () => {
    const e = engineRef.current;
    if (!e) return;
    const on = !soundOn;
    if (on) e.sound.enable();
    e.sound.muted = !on;
    setSoundOn(on);
  };

  const toggleBlueprint = () => {
    const on = !blueprint;
    engineRef.current?.setBlueprint(on);
    setBlueprint(on);
  };

  // the panel each project rides on, in engine order
  const byPanel = ["lid", "front", "right", "back", "left"].map((id) => projects.find((p) => p.panel === id)!);

  return (
    <>
      <div className={`stage${ready ? " ready" : ""}`} aria-hidden="true">
        <canvas ref={canvasRef} />
      </div>
      {!ready && !failed && (
        <div className="loader" aria-hidden="true">
          <i /> OPENING THE BOX
        </div>
      )}

      {!failed && (
        <div className="callouts">
          <svg aria-hidden="true">
            {byPanel.map((p, i) => (
              <g key={p.n}>
                <line ref={(el) => { lineRefs.current[i] = el; }} style={{ opacity: 0 }} />
                <circle r="3.5" ref={(el) => { dotRefs.current[i] = el; }} style={{ opacity: 0 }} />
              </g>
            ))}
          </svg>
          {byPanel.map((p, i) => (
            <a
              key={p.n}
              ref={(el) => { labelRefs.current[i] = el; }}
              className={`callout accent-${p.accent}`}
              href={p.href}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={-1}
              aria-label={`${p.name}, live site`}
            >
              <b>{p.n}</b>
              <span className="nm">{p.name.toUpperCase()}</span>
            </a>
          ))}
        </div>
      )}

      <div className="box-ctl" hidden={!ready}>
        <button
          type="button"
          className={`ctl hold${opened ? " done" : ""}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            startHold();
          }}
          onPointerUp={endHold}
          onPointerCancel={endHold}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) {
              e.preventDefault();
              startHold();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === " " || e.key === "Enter") endHold();
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Hold to open the box"
        >
          <svg className="ring" viewBox="0 0 26 26" aria-hidden="true">
            <circle className="track" cx="13" cy="13" r="10" />
            <circle
              ref={ringRef}
              className="fill"
              cx="13"
              cy="13"
              r="10"
              strokeDasharray={RING}
              strokeDashoffset={RING}
            />
          </svg>
          {opened ? "OPEN" : <>HOLD<span className="long"> TO OPEN</span></>}
        </button>
        <button type="button" className="ctl" aria-pressed={soundOn} onClick={toggleSound} aria-label="Sound">
          ♪<span className="long">{soundOn ? " SOUND ON" : " SOUND OFF"}</span>
        </button>
        <button type="button" className="ctl" aria-pressed={blueprint} onClick={toggleBlueprint} aria-label="Blueprint view">
          ⌗<span className="long"> BLUEPRINT</span>
        </button>
      </div>
    </>
  );
}
