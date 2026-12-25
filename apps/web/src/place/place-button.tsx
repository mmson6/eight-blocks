"use client";

import { type ReactNode, useState } from "react";
import type { PlaceChoice } from "./cookie";
import { PlaceSheet } from "./place-sheet";

/** Opens "Where are you?" (Web 1.19). `locate`: asks the device at once. */
export function PlaceButton({
  market,
  place,
  locate,
  className,
  children,
}: {
  readonly market: { readonly slug: string; readonly name: string };
  readonly place: PlaceChoice | null;
  readonly locate?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open ? (
        <PlaceSheet market={market} place={place} locate={locate ?? false} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
