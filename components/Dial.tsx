"use client";
import { useEffect, useRef, useState } from "react";
import Crest from "./Crest";

const WANT = [2, 6];
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);

/** The combination: the hour it is now, then sunrise. Entirely optional. */
export default function Dial({ onTurn, onSolved }: { onTurn: (angle: number) => void; onSolved: () => void }) {
  const [hour, setHour] = useState(12);
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(false);
  const face = useRef<HTMLDivElement>(null);

  useEffect(() => { face.current?.focus(); }, []);
  useEffect(() => { onTurn((hour / 12) * Math.PI * 2); }, [hour, onTurn]);
  // a number counts once the dial has rested on it, like a real lock
  useEffect(() => {
    if (step === WANT.length) {
      const t = setTimeout(onSolved, 350);
      return () => clearTimeout(t);
    }
    if (held || hour !== WANT[step]) return;
    const t = setTimeout(() => setStep(step + 1), 450);
    return () => clearTimeout(t);
  }, [held, hour, step, onSolved]);

  const point = (ev: React.PointerEvent<HTMLDivElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const a = Math.atan2(ev.clientX - r.left - r.width / 2, -(ev.clientY - r.top - r.height / 2));
    setHour(((Math.round((a / (Math.PI * 2)) * 12) + 11) % 12) + 1);
  };
  const turn = (by: number) => setHour((h) => ((h - 1 + by + 12) % 12) + 1);

  return (
    <div className="n-lock">
      <div
        ref={face}
        className="n-face"
        role="slider"
        tabIndex={0}
        aria-label="Combination dial"
        aria-valuemin={1}
        aria-valuemax={12}
        aria-valuenow={hour}
        aria-describedby="n-clue"
        onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); setHeld(true); point(ev); }}
        onPointerMove={(ev) => { if (held) point(ev); }}
        onPointerUp={() => setHeld(false)}
        onPointerCancel={() => setHeld(false)}
        onKeyDown={(ev) => {
          const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key];
          if (!by) return;
          ev.preventDefault();
          turn(by);
        }}
      >
        <svg className="n-ring" viewBox="0 0 64 64" aria-hidden="true">
          <circle className="n-track" cx="32" cy="32" r="30" />
          {HOURS.map((h) => {
            const a = (h / 12) * Math.PI * 2;
            return <text key={h} x={(32 + Math.sin(a) * 24).toFixed(2)} y={(32 - Math.cos(a) * 24).toFixed(2)} data-on={h === hour || undefined}>{h}</text>;
          })}
        </svg>
        <div className="n-knob" style={{ rotate: `${hour * 30}deg` }}><Crest /></div>
      </div>
      <p id="n-clue">Set the hour on the clock above, then sunrise. In Nairobi that&apos;s about six.</p>
      <p className="n-step" role="status">{step === 0 ? "0 of 2 set" : step === 1 ? "1 of 2 set" : "open"}</p>
    </div>
  );
}
