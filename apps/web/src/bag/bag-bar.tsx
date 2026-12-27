"use client";

import { ButtonLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useBags } from "./bag-button";
import { useBag } from "./use-bag";

/** On a phone the way to the bag stays at the bottom of the lists. */
export function BagBar({ first }: { readonly first: number }) {
  const n = useBags(first);
  const [bag] = useBag("");
  if (n === 0) return null;
  const sum = bag.lines.reduce((s, l) => s + (l.saw?.priceCents ?? 0) * l.quantity, 0);
  return (
    <div className="bag-bar on-phone">
      <ButtonLink to="/bag" full spread>
        <span>View bag, {w.count(n, "bag")}</span>
        {sum > 0 ? <span>{w.usd(sum)}</span> : null}
      </ButtonLink>
    </div>
  );
}
