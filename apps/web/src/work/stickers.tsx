"use client";

import {
  type AnswerOf,
  type getStickers,
  notePrinted,
  type Sticker,
  setShopHabits,
} from "@eightblocks/contracts";
import { Button, Check, Choices, Icon, Muted, Panel, Row, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { flushSync } from "react-dom";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Bags = AnswerOf<typeof getStickers>;

/** For a bag that somebody takes from the shelf: what it is, and from when. */
function DateLabel({ sticker: s, shop, address }: LabelOf) {
  const facts: [string, string][] = [
    ["Roasted", s.roastedOn ? w.day(s.roastedOn) : ""],
    ["Best from", s.best ? w.monthDay(s.best.from) : ""],
  ];
  return (
    <div className="sticker">
      <Row between align="baseline" gap={8}>
        <strong>{s.coffee}</strong>
        <span>{address ? w.bothWeights(s.size) : s.size}</span>
      </Row>
      <dl>
        {facts.map(([name, value]) =>
          value ? (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      <Inside sticker={s} />
      <p>{address ? `${shop}, ${address}` : shop}</p>
    </div>
  );
}

interface LabelOf {
  readonly sticker: Sticker;
  readonly shop: string;
  /** Their bags have no label of their own, so the address has to stand on this one. */
  readonly address: string | null;
}

const Inside = ({ sticker: s }: { readonly sticker: Sticker }) => (
  <>
    {s.ingredients ? <p>Ingredients: {s.ingredients}</p> : null}
    {s.allergens ? <p>Contains: {s.allergens}</p> : null}
  </>
);

/** For the bag of an order. The name is the largest word: that is what somebody looks for on the shelf (roasters 4.9). */
function NameLabel({ sticker: s, shop, address }: LabelOf) {
  // A long name gets smaller letters, and never a second line that would push the rest off the paper.
  const size = s.called.length > 22 ? 22 : s.called.length > 14 ? 28 : 38;
  return (
    <div className="sticker sticker--named">
      <Row between align="baseline" gap={8}>
        <strong style={{ fontSize: size, lineHeight: `${size + 4}px` }}>{s.called}</strong>
        {s.of > 1 ? (
          <span className="sticker__of">
            {s.n} of {s.of}
          </span>
        ) : null}
      </Row>
      {s.typedName ? <span className="sticker__typed">{s.typedName}</span> : null}
      <div>
        <span className="sticker__coffee">
          {s.coffee}
          {s.decaf && !/decaf/i.test(s.coffee) ? ", decaf" : ""}
        </span>
        <span>
          {w.bothWeights(s.size)}, <b>{w.grind(s.grind)}</b>
        </span>
        <span>
          {s.roastedOn ? `Roasted ${w.monthDayYear(s.roastedOn)}` : ""}
          {s.best ? `. Best ${w.days(s.best.from, s.best.until)}` : ""}
        </span>
        <Inside sticker={s} />
      </div>
      <Row between align="baseline" gap={8}>
        <span>
          {s.get === "pickup" ? "Paid" : "By mail"}
          {s.gift ? ", a gift" : ""}
          {address ? `. ${shop}, ${address}` : ""}
        </span>
        <span className={s.sameName ? "sticker__of" : undefined}>{s.number}</span>
      </Row>
    </div>
  );
}

/** The law wants the name and the address of the shop on a bag that has no label of its own. Asked once, and kept. */
function AddressToo({ slug, withAddress }: { readonly slug: string; readonly withAddress: boolean | null }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const say = (yes: boolean) =>
    run(async () => {
      await askApi(setShopHabits, { params: { shop: slug }, body: { stickerWithAddress: yes } });
      router.refresh();
    });
  return (
    <Panel>
      <Stack gap={12}>
        {withAddress === null ? (
          <>
            <SmallTitle as="h2">Do your bags have a label of their own?</SmallTitle>
            <Muted as="p">
              Somewhere on every bag your name, your address and the weight have to stand. If your bags are
              plain, this sticker does it.
            </Muted>
            <Row gap={8} wrap>
              <Button look="second" small busy={busy} onClick={() => say(false)}>
                Yes, they do
              </Button>
              <Button look="second" small busy={busy} onClick={() => say(true)}>
                No, they are plain
              </Button>
            </Row>
          </>
        ) : (
          <Check checked={withAddress} onChange={(e) => say(e.target.checked)}>
            Your name and address on it, too
          </Check>
        )}
        <Wrong>{wrong}</Wrong>
      </Stack>
    </Panel>
  );
}

/** Stickers for the bags of a roast, or of one order (Web 7.21). */
export function Stickers({ slug, bags }: { readonly slug: string; readonly bags: Bags }) {
  const [what, setWhat] = useState<"named" | "dates">("named");
  const [paper, setPaper] = useState<"roll" | "letter">("letter");
  const [first, setFirst] = useState(false);
  const dates = what === "dates";
  const all = dates
    ? [...new Map(bags.stickers.map((s) => [`${s.coffee}${s.size}${s.roastedOn}`, s])).values()]
    : bags.stickers;
  const shown = first ? all.slice(0, 1) : all;
  const sample = all[0];
  const print = (one: boolean) => {
    flushSync(() => setFirst(one));
    window.print();
    setFirst(false);
    // The next person at the printer reads which paper lies in it.
    void askApi(notePrinted, { params: { shop: slug }, body: { what: "stickers" } }).catch(() => undefined);
  };
  if (!sample) return null;
  const address = bags.withAddress ? bags.address : null;
  const Label = dates ? DateLabel : NameLabel;
  return (
    <>
      <style>
        {paper === "roll"
          ? "@page { size: 4in 2in; margin: 0; }"
          : "@page { size: letter; margin: 0.5in 0.15in; }"}
      </style>
      <Split
        width={320}
        gap={[24, 56]}
        side={
          <Stack gap={16}>
            <Panel>
              <Choices
                name="paper"
                legend="Paper"
                value={paper}
                onChange={setPaper}
                options={[
                  { value: "letter", title: "A letter sheet", detail: "Ten labels, 2 × 4 inches" },
                  { value: "roll", title: "A label printer", detail: "One label, 2 × 4 inches" },
                ]}
              />
            </Panel>
            <AddressToo slug={slug} withAddress={bags.withAddress} />
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">Why it is worth it</SmallTitle>
                <Muted as="p">
                  The wrong grind is the most common problem with a bag. The grind on the sticker is the
                  simplest way to stop it.
                </Muted>
              </Stack>
            </Panel>
          </Stack>
        }
      >
        <Stack gap={[24, 32]}>
          <div className="sticker-stage">
            <Label sticker={sample} shop={bags.shop} address={address} />
          </div>
          <Choices
            name="what"
            legend="What stands on them"
            hideLegend
            value={what}
            onChange={setWhat}
            options={[
              {
                value: "named",
                title: "One for each bag, with name and grind",
                detail: "The right bag finds the right person",
              },
              { value: "dates", title: "Only the roast date", detail: "For the bags on your shelf" },
            ]}
          />
          <Row gap={12} wrap>
            <Button full="phone" onClick={() => print(false)}>
              <Icon name="print" size={18} />
              Print {w.count(all.length, "sticker")}
            </Button>
            {all.length > 1 ? (
              <Button look="second" full="phone" onClick={() => print(true)}>
                Print one to test
              </Button>
            ) : null}
          </Row>
        </Stack>
      </Split>
      <div className={`sticker-sheet print-part sticker-sheet--${paper}`} aria-hidden="true">
        {shown.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: one for each bag, two bags can be the same
          <Label key={i} sticker={s} shop={bags.shop} address={address} />
        ))}
      </div>
    </>
  );
}
