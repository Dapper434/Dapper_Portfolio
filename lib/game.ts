"use client";
import { useSyncExternalStore } from "react";
import { projects } from "./content";
import { flags } from "./flags";

// Five projects, five levels. Look at one for a moment and it counts. Progress
// stays in this browser; nothing is sent anywhere.

export type Toast = { id: number; title: string; text: string };
type State = { found: readonly number[]; queue: readonly Toast[] };

const KEY = "night-levels";
const NAMES = ["First Place", "On the Podium", "Good Credit", "Solo Run", "Supply Line"];
const EMPTY: State = { found: [], queue: [] };

let state = EMPTY;
let read = false;
let id = 0;
const subs = new Set<() => void>();

const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  if (next.found) {
    document.documentElement.dataset.found = next.found.join(" ");
    try { localStorage.setItem(KEY, JSON.stringify(next.found)); } catch { /* private mode */ }
  }
  subs.forEach((f) => f());
};

export const game = {
  /** pick up where this browser left off */
  resume() {
    if (read) return;
    read = true;
    if (flags().drawer) { // test builds: as if everything had been found, without saving it
      state = { ...state, found: projects.map((_, i) => i) };
      document.documentElement.dataset.found = state.found.join(" ");
      subs.forEach((f) => f());
      return;
    }
    try {
      const old: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(old)) set({ found: projects.map((_, i) => i).filter((i) => old.includes(i)) });
    } catch { /* unreadable: start again */ }
  },
  visit(i: number) {
    if (state.found.includes(i)) return;
    set({ found: [...state.found, i].sort((a, b) => a - b) });
    this.say(NAMES[i] ?? projects[i].name, `Level ${projects[i].n}, ${projects[i].name}`);
    if (this.all()) this.say("All five found", "A drawer opens in the front of the box at sunrise");
  },
  say(title: string, text: string) { set({ queue: [...state.queue, { id: ++id, title, text }] }); },
  next() { set({ queue: state.queue.slice(1) }); },
  all: () => state.found.length === projects.length,
  restart() { set({ found: [], queue: [] }); },
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};

export const useGame = () => useSyncExternalStore(game.subscribe, () => state, () => EMPTY);
