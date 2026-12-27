"use client";
import { useEffect, useRef } from "react";
import { projects } from "@/lib/content";
import { NightEngine, type NightFrame } from "@/lib/night/NightEngine";
import type { Story } from "@/lib/night/story";

export type SceneProps = {
  story: Story;
  reduced: boolean;
  opening: boolean;
  onEngine: (e: NightEngine) => void;
  onFrame: (f: NightFrame) => void;
  /** "dial": the box can be shown. "whole": forest and city are in too. */
  onStage: (s: "dial" | "whole") => void;
  onFail: (why: unknown) => void;
};

/** The canvas. Loaded in the browser only, after the page is on screen. */
export default function Scene(p: SceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const props = useRef(p);

  useEffect(() => {
    const { story, reduced, opening, onEngine, onFrame, onStage, onFail } = props.current;
    let e: NightEngine | null = null;
    let dead = false;
    try {
      e = new NightEngine(canvas.current!, reduced, story);
      e.onFrame = onFrame;
      onEngine(e);
      e.start(projects.map((x) => x.shot), opening, () => { if (!dead) onStage("dial"); })
        .then(() => { if (!dead) onStage("whole"); })
        .catch((err) => { if (!dead) onFail(err); });
    } catch (err) {
      onFail(err);
    }
    return () => { dead = true; e?.dispose(); };
  }, []);

  return <canvas ref={canvas} className="n-canvas" aria-hidden="true" />;
}
