"use client";

import { Button, Icon } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { playOrder, useSound } from "./sound";

const EVERY_MS = 60_000;

/**
 * The page of today keeps itself up to date, and says so when a new order is there: with words for a screen reader, and
 * with a sound for whoever wants one (Web 7.1, 9.4). A browser plays no sound before somebody has touched the page.
 */
export function NewOrders({ newest, sound }: { readonly newest: string | null; readonly sound: boolean }) {
  const router = useRouter();
  const known = useRef(newest);
  const { awake, wake } = useSound(sound);
  const [silent, setSilent] = useState(false);
  const [said, setSaid] = useState("");

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);

  useEffect(() => {
    if (newest === null || newest === known.current) return;
    known.current = newest;
    setSaid(`A new order is here: ${newest}`);
    if (sound && !playOrder()) setSilent(true);
  }, [newest, sound]);

  return (
    <>
      <span role="status" className="sr-only">
        {said}
      </span>
      {silent && !awake ? (
        <div>
          <Button look="second" small onClick={wake}>
            <Icon name="alert" size={18} />
            Switch the sound on
          </Button>
        </div>
      ) : null}
    </>
  );
}
