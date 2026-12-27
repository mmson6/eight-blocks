"use client";

import { Button } from "@eightblocks/ui";
import { useState } from "react";

/** Opens what the phone shares with. Where there is no such thing, the link is copied, and the button says so. */
export function ShareLink({ url, text }: { readonly url: string; readonly text: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    if (navigator.share) {
      // Closing it without sending is no mistake.
      await navigator.share({ url, text }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    setDone(true);
    setTimeout(() => setDone(false), 2500);
  };
  return (
    <Button full onClick={() => void share()}>
      <span role="status">{done ? "Copied. Now send it." : "Share"}</span>
    </Button>
  );
}
