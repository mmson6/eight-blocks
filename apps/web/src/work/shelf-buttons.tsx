"use client";

import { handOverMany, shelfIsRight, type ToKeep, takeOffShelf, tickPacked } from "@eightblocks/contracts";
import { Button, Row, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** The count before closing (roasters 2.9). */
export function ShelfIsRight({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        small
        busy={busy}
        onClick={() =>
          run(async () => {
            await askApi(shelfIsRight, { params: { shop } });
            router.refresh();
          })
        }
      >
        That is right
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** Nobody saw it, but the count says that the bag is gone. So it was handed over today. */
export function ItIsGone({
  shop,
  number,
  name,
}: {
  readonly shop: string;
  readonly number: string;
  readonly name: string;
}) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        look={sure ? "main" : "second"}
        small
        busy={busy}
        aria-label={`${sure ? "Yes, it is gone" : "It is gone"}, ${name}`}
        onClick={() => {
          if (!sure) return setSure(true);
          void run(async () => {
            await askApi(handOverMany, {
              params: { shop },
              body: { numbers: [number], proof: "count", idSeen: false },
            });
            router.refresh();
          });
        }}
      >
        {sure ? "Yes, it is gone" : "It is gone"}
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** A ready bag that was sold in an order that is not complete yet: it stands with its name on it now, and nobody hears anything. */
export function SetAsideNow({
  shop,
  name,
  bags,
  done,
}: {
  readonly shop: string;
  readonly name: string;
  readonly bags: ToKeep["bags"];
  readonly done?: () => Promise<void>;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        small
        busy={busy}
        aria-label={`${bags.length === 1 ? "It is" : "They are"} set aside, ${name}`}
        onClick={() =>
          run(async () => {
            await askApi(tickPacked, { params: { shop }, body: { bags: [...bags], packed: true } });
            await done?.();
            router.refresh();
          })
        }
      >
        {bags.length === 1 ? "It is set aside" : "They are set aside"}
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** A fresh bag can be sold again without the old name on it. An old one is for the team. */
export function TakeOff({
  shop,
  number,
  name,
  sellable,
}: {
  readonly shop: string;
  readonly number: string;
  readonly name: string;
  readonly sellable: number;
}) {
  const router = useRouter();
  const [said, setSaid] = useState("");
  const { busy, wrong, run } = useCall();
  const take = (sellAgain: boolean) =>
    run(async () => {
      const { bags } = await askApi(takeOffShelf, { params: { shop, number }, body: { sellAgain } });
      setSaid(bags > 0 ? `${w.sentence(w.count(bags, "bag"))} can be bought again` : "Off the shelf");
      router.refresh();
    });
  if (said) return <Text role="status">{said}</Text>;
  return (
    <>
      <Row gap={8} wrap>
        {sellable > 0 ? (
          <Button small busy={busy} aria-label={`Sell it again, ${name}`} onClick={() => take(true)}>
            Sell it again
          </Button>
        ) : null}
        <Button
          look="second"
          small
          busy={busy}
          aria-label={`Off the shelf, ${name}`}
          onClick={() => take(false)}
        >
          Off the shelf
        </Button>
      </Row>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
