"use client";

import { type AnswerOf, answerStoreChange, type getStore, setStore } from "@eightblocks/contracts";
import { Button, Halves, Muted, P, Row, Rule, SmallTitle, Stack, Table, Toggle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Store = AnswerOf<typeof getStore>;
type Change = Store["changes"][number];

const WHAT: Readonly<Record<Change["kind"], (c: Change) => string>> = {
  price: (c) => `Price of ${c.size ?? "it"}`,
  sold_out: () => "Sold out there",
  back: () => "On sale again there",
  gone: () => "Taken away there",
  new_coffee: () => "New coffee",
};
const BUTTON: Readonly<Record<Change["kind"], string>> = {
  price: "Take it",
  sold_out: "Take it",
  back: "Take it",
  gone: "Archive it here",
  new_coffee: "Add a draft",
};
const SMALL_CHANGE = 300;

/** What is different in their own store since last night (Web 8.20). */
export function StoreChanges({ shop, store }: { readonly shop: string; readonly store: Store }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const answer = (ids: readonly string[], take: boolean) =>
    run(async () => {
      await askApi(answerStoreChange, { params: { shop }, body: { ids: [...ids], take } });
      router.refresh();
    });
  const change = (body: { looksEveryNight?: boolean; takePriceUpToCents?: number | null }) =>
    run(async () => {
      await askApi(setStore, { params: { shop }, body });
      router.refresh();
    });
  const { changes, link } = store;
  const all = changes.map((c) => c.id);
  return (
    <Stack gap={[24, 36]}>
      {changes.length > 0 ? (
        <>
          <Table
            caption="What changed"
            columns={[
              { name: "Coffee" },
              { name: "What changed" },
              { name: "Here" },
              { name: "There" },
              { name: <span className="sr-only">Your answer</span> },
            ]}
            rows={changes.map((c) => {
              const take = (
                <Button
                  key="button"
                  look="second"
                  small
                  busy={busy}
                  aria-label={`${BUTTON[c.kind]}, ${c.name}`}
                  onClick={() => answer([c.id], true)}
                >
                  {BUTTON[c.kind]}
                </Button>
              );
              return {
                key: c.id,
                phone: {
                  title: c.name,
                  sub: `${WHAT[c.kind](c)}: ${c.here}, there ${c.there}`,
                  // With one change the button under the table is enough.
                  ...(changes.length > 1 ? { action: take } : {}),
                },
                cells: [c.name, WHAT[c.kind](c), c.here, c.there, changes.length > 1 ? take : ""],
              };
            })}
          />
          <Wrong>{wrong}</Wrong>
          <Row gap={12} wrap>
            <Button full="phone" busy={busy} onClick={() => answer(all, true)}>
              {all.length === 1 && changes[0]
                ? BUTTON[changes[0].kind]
                : all.length === 2
                  ? "Take both"
                  : `Take all ${w.numberWord(all.length)}`}
            </Button>
            <Button look="second" full="phone" busy={busy} onClick={() => answer(all, false)}>
              Not now
            </Button>
          </Row>
        </>
      ) : (
        <P size={17}>
          {link?.looksEveryNight
            ? "Nothing is different. We look again tonight."
            : "We do not look at your store at the moment."}
        </P>
      )}
      <Halves>
        <Stack gap={10}>
          <SmallTitle as="h2">How this works</SmallTitle>
          <P size={16}>
            We look at your public product list once a night. Nothing here changes until you say yes. Stock is
            never taken over, because your store does not know what we sold.
          </P>
        </Stack>
        {link ? (
          <Stack className="lined-block">
            <Toggle
              label="Look every night"
              sub={link.url}
              on={link.looksEveryNight}
              disabled={busy}
              onChange={(looksEveryNight) => change({ looksEveryNight })}
            />
            <Rule />
            <Toggle
              label="Take price changes by themselves"
              sub="Only up to $3 at a time"
              on={link.takePriceUpToCents !== null}
              disabled={busy}
              onChange={(yes) => change({ takePriceUpToCents: yes ? SMALL_CHANGE : null })}
            />
          </Stack>
        ) : (
          <Muted as="p">No store is connected.</Muted>
        )}
      </Halves>
      {changes.length === 0 ? <Wrong>{wrong}</Wrong> : null}
    </Stack>
  );
}
