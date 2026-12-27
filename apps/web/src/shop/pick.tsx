"use client";

import type { CoffeePage } from "@eightblocks/contracts";
import { Muted, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { withLine } from "../bag/cookie";
import { bagNow, saveBag } from "../bag/use-bag";

type Size = CoffeePage["sizes"][number];
export type From = "shelf" | "roast";

/** What an email says somebody had the last time: `?bags=2&grams=340&grind=espresso`. */
export interface Usual {
  readonly bags: number | null;
  readonly grams: number | null;
  readonly grind: string | null;
}

/** What somebody picks for one coffee: size, grind, how many, from the shelf or from the next roast. */
export function usePick(
  coffee: Pick<CoffeePage, "sizes" | "roast" | "ready">,
  start: { readonly from?: From; readonly usual?: Usual } = {},
) {
  const { usual } = start;
  const [sizeId, setSizeId] = useState(
    () =>
      (
        coffee.sizes.find((s) => s.grams !== null && s.grams === usual?.grams) ??
        coffee.sizes.find((s) => s.ready !== null) ??
        coffee.sizes[0]
      )?.variantId ?? "",
  );
  const [grind, setGrind] = useState(usual?.grind ?? "whole_bean");
  const [quantity, setQuantity] = useState(usual?.bags ?? 1);
  const [rather, setRather] = useState<From>(start.from ?? "shelf");
  const size = coffee.sizes.find((s) => s.variantId === sizeId) ?? coffee.sizes[0];
  const from: From = size?.ready && (rather === "shelf" || !size.fromRoast) ? "shelf" : "roast";
  const ground = size?.grinds.includes(grind) ? grind : (size?.grinds[0] ?? "whole_bean");
  const day = from === "shelf" ? (size?.ready ?? null) : (coffee.roast?.on ?? null);

  const putInBag = () => {
    if (!size) return;
    saveBag(
      withLine(bagNow(), {
        variantId: size.variantId,
        grind: ground as "whole_bean",
        quantity,
        from,
        saw: { priceCents: size.priceCents, day },
      }),
    );
  };
  return {
    size,
    from,
    grind: ground,
    quantity,
    total: (size?.priceCents ?? 0) * quantity,
    setSizeId,
    setGrind,
    setQuantity,
    setRather,
    putInBag,
  };
}
export type Picked = ReturnType<typeof usePick>;

export function Sizes({ sizes, pick }: { readonly sizes: readonly Size[]; readonly pick: Picked }) {
  const cups = sizes.filter((s) => s.grams !== null);
  return (
    <Stack gap={10}>
      <Text strong id="size-label">
        Size
      </Text>
      {/* biome-ignore lint/a11y/useSemanticElements: buttons of which one is pressed */}
      <div className="sizes" role="group" aria-labelledby="size-label">
        {sizes.map((s) => {
          const on = s.variantId === pick.size?.variantId;
          return (
            <button
              key={s.variantId}
              type="button"
              className={on ? "btn btn--chosen" : "btn btn--chip"}
              aria-pressed={on}
              onClick={() => pick.setSizeId(s.variantId)}
            >
              <span>{s.label}</span>
              <span>{w.price(s.priceCents)}</span>
            </button>
          );
        })}
      </div>
      {cups.length > 0 ? (
        <Muted size={14}>
          {cups
            .slice(0, 2)
            .map((s, i) => `${s.label} makes about ${w.cups(s.grams ?? 0)}${i === 0 ? " cups" : ""}.`)
            .join(" ")}
        </Muted>
      ) : null}
    </Stack>
  );
}

export function Grinds({ pick }: { readonly pick: Picked }) {
  const grinds = pick.size?.grinds ?? [];
  if (grinds.length < 2) return grinds[0] ? <Muted>{w.sentence(w.grind(grinds[0]))} only</Muted> : null;
  return (
    <Stack gap={10}>
      <Text strong id="grind-label">
        Grind
      </Text>
      {/* biome-ignore lint/a11y/useSemanticElements: buttons of which one is pressed */}
      <div className="row row--wrap" style={{ gap: 8 }} role="group" aria-labelledby="grind-label">
        {grinds.map((g) => (
          <button
            key={g}
            type="button"
            className={g === pick.grind ? "btn btn--small btn--chosen" : "btn btn--small btn--chip"}
            aria-pressed={g === pick.grind}
            onClick={() => pick.setGrind(g)}
          >
            {w.sentence(w.grind(g))}
          </button>
        ))}
      </div>
    </Stack>
  );
}
