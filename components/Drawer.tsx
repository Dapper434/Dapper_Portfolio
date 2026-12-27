"use client";
import { useRef } from "react";
import { note, projects } from "@/lib/content";
import { game, useGame } from "@/lib/game";

/** The hidden drawer: only there once all five projects have been seen. */
export default function Drawer() {
  const { found } = useGame();
  const box = useRef<HTMLDialogElement>(null);
  const all = found.length === projects.length;
  return (
    <div className="n-secret">
      {all && <button type="button" className="n-link" onClick={() => box.current?.showModal()}>read the note in the drawer</button>}
      <dialog ref={box} className="n-note" aria-labelledby="n-note-title">
        <h2 id="n-note-title">{note.title}</h2>
        {note.draft && <p className="n-draft">Draft. Kevin&apos;s own words go here, in lib/content.ts.</p>}
        {note.text.map((t) => <p key={t}>{t}</p>)}
        <div className="n-acts">
          <button type="button" className="n-btn" onClick={() => box.current?.close()}>close the drawer</button>
          <button type="button" className="n-link" onClick={() => { box.current?.close(); game.restart(); }}>start the levels again</button>
        </div>
      </dialog>
    </div>
  );
}
