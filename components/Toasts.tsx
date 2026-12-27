"use client";
import { useEffect } from "react";
import { game, useGame } from "@/lib/game";

const SHOW = 4200;
const BRIEF = 2600; // when more are waiting
const CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

/** Achievements, one at a time. The region is always there, so a screen
 *  reader hears each one without losing its place. */
export default function Toasts({ onSecret }: { onSecret: () => void }) {
  const { queue } = useGame();
  const now = queue[0];
  const show = queue.length > 1 ? BRIEF : SHOW;

  useEffect(() => {
    if (!now) return;
    const t = setTimeout(() => game.next(), show);
    return () => clearTimeout(t);
  }, [now, show]);

  useEffect(() => {
    let at = 0;
    const key = (ev: KeyboardEvent) => {
      const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      at = k === CODE[at] ? at + 1 : k === CODE[0] ? (at === 2 ? 2 : 1) : 0;
      if (at < CODE.length) return;
      at = 0;
      onSecret();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onSecret]);

  return (
    <div className="n-toasts" role="status" aria-live="polite">
      {now && (
        <p className="n-toast" key={now.id} style={{ "--show": `${show}ms` } as React.CSSProperties}>
          <b>{now.title}</b>
          <span>{now.text}</span>
        </p>
      )}
    </div>
  );
}
