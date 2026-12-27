"use client";

import { Button } from "@eightblocks/ui";
import { useState } from "react";

/** Copies words, and says that it did. */
export function CopyButton({
  text,
  children = "Copy",
}: {
  readonly text: string;
  readonly children?: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <Button
      look="second"
      small
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        });
      }}
    >
      <span role="status">{done ? "Copied" : children}</span>
    </Button>
  );
}
