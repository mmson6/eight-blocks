"use client";

import { Icon } from "@eightblocks/ui";
import Link from "next/link";
import { useEffect, useState } from "react";
import { bagsIn } from "./cookie";
import { useBag } from "./use-bag";

/** How many bags are in it. The server says it first, then this browser's own bag. */
export function useBags(first: number): number {
  const [bag] = useBag("");
  const [awake, setAwake] = useState(false);
  useEffect(() => setAwake(true), []);
  return awake ? bagsIn(bag) : first;
}

export function BagButton({ first }: { readonly first: number }) {
  const n = useBags(first);
  return (
    <Link
      href="/bag"
      className="head__bag"
      aria-label={n ? `Bag, ${n} ${n === 1 ? "item" : "items"}` : "Bag"}
    >
      <Icon name="bag" size={22} stroke={1.6} />
      {n ? <span>{n}</span> : null}
    </Link>
  );
}
