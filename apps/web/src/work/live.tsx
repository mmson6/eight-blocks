"use client";

import { Note } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sendTaps, tapsKept } from "./taps";

const EVERY = 15_000;

/** Keeps a page of the shop true: asks again every 15 seconds while somebody looks, and sends the taps that waited. */
export function Live() {
  const router = useRouter();
  const [kept, setKept] = useState(0);
  useEffect(() => {
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      if (tapsKept() > 0 && navigator.onLine) await sendTaps();
      setKept(tapsKept());
      if (navigator.onLine) router.refresh();
    };
    if (tapsKept() > 0) void look();
    const timer = window.setInterval(look, EVERY);
    window.addEventListener("online", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [router]);
  return kept > 0 ? (
    <Note
      kind="look"
      title={`${w.count(kept, "pickup")} ${kept === 1 ? "waits" : "wait"} for the connection`}
    >
      <span>Kept on this device. It goes out by itself.</span>
    </Note>
  ) : null;
}
