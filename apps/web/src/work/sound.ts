"use client";

import { useCallback, useEffect, useState } from "react";

// The sounds of the page Today: two short notes for a new order, and a bell for somebody at the counter. Drawn here, so there is no file to load.
// A browser plays nothing before somebody has touched the page.

let player: AudioContext | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};

export const canSound = (): boolean => player?.state === "running";

async function wake(): Promise<void> {
  player ??= new AudioContext();
  if (player.state === "suspended") await player.resume().catch(() => undefined);
  tell();
}

function play(notes: readonly (readonly [at: number, pitch: number, volume: number])[]): boolean {
  if (player?.state !== "running") return false;
  for (const [at, pitch, loud] of notes) {
    const start = player.currentTime + at;
    const note = player.createOscillator();
    const volume = player.createGain();
    note.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(loud, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    note.connect(volume).connect(player.destination);
    note.start(start);
    note.stop(start + 0.55);
  }
  return true;
}
export const playOrder = (): boolean =>
  play([
    [0, 880, 0.35],
    [0.18, 1175, 0.35],
  ]);
/** Louder and longer: a grinder may be running beside it. */
export const playBell = (): boolean =>
  play([
    [0, 1319, 0.8],
    [0.28, 1047, 0.8],
    [0.9, 1319, 0.8],
    [1.18, 1047, 0.8],
  ]);

/** Whether this page can make a sound, and the press that lets it. Any click on the page is one, too. */
export function useSound(wanted: boolean): { readonly awake: boolean; readonly wake: () => void } {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    const look = () => setAwake(canSound());
    look();
    listeners.add(look);
    return () => {
      listeners.delete(look);
    };
  }, []);
  useEffect(() => {
    if (!wanted) return;
    // Not at the first touch, but when the click is over: the page may lose a line then, and whatever they wanted to press would move away.
    const first = () => void wake();
    window.addEventListener("click", first, { once: true });
    return () => window.removeEventListener("click", first);
  }, [wanted]);
  return { awake, wake: useCallback(() => void wake(), []) };
}
