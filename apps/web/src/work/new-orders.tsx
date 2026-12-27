"use client";

import { Button, Icon } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const EVERY_MS = 60_000;

/** Two short notes. Drawn here, so there is no file to load when the kitchen has no signal. */
function ring(sound: AudioContext): void {
  for (const [at, pitch] of [
    [0, 880],
    [0.18, 1175],
  ] as const) {
    const start = sound.currentTime + at;
    const note = sound.createOscillator();
    const volume = sound.createGain();
    note.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    note.connect(volume).connect(sound.destination);
    note.start(start);
    note.stop(start + 0.55);
  }
}

/**
 * The page of today keeps itself up to date, and says so when a new order is there: with words for a screen reader, and
 * with a sound for whoever wants one (Web 7.1, 9.4). A browser plays no sound before somebody has touched the page.
 */
export function NewOrders({ newest, sound }: { readonly newest: string | null; readonly sound: boolean }) {
  const router = useRouter();
  const known = useRef(newest);
  const player = useRef<AudioContext | null>(null);
  const [silent, setSilent] = useState(false);
  const [said, setSaid] = useState("");

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);

  const wake = useCallback(async () => {
    player.current ??= new AudioContext();
    if (player.current.state === "suspended") await player.current.resume().catch(() => undefined);
    setSilent(player.current.state !== "running");
  }, []);

  useEffect(() => {
    if (!sound) return;
    const first = () => void wake();
    window.addEventListener("pointerdown", first, { once: true });
    return () => window.removeEventListener("pointerdown", first);
  }, [sound, wake]);

  useEffect(() => {
    if (newest === null || newest === known.current) return;
    known.current = newest;
    setSaid(`A new order is here: ${newest}`);
    if (!sound) return;
    if (player.current?.state === "running") ring(player.current);
    else setSilent(true);
  }, [newest, sound]);

  return (
    <>
      <span role="status" className="sr-only">
        {said}
      </span>
      {silent ? (
        <div>
          <Button look="second" small onClick={() => void wake()}>
            <Icon name="alert" size={18} />
            Switch the sound on
          </Button>
        </div>
      ) : null}
    </>
  );
}
