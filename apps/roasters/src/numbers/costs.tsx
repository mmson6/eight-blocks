import { type AnswerOf, getCosts } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import type { IconName } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Round } from "@eightblocks/phone/kit/round";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Pane } from "../kit/pane";
import { Dot, Hint, Num, PartsBar, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { COST_COLORS, REST, whole } from "./parts";
import { useReceiptsLater } from "./receipts-later";
import { Turn } from "./week";

type Costs = AnswerOf<typeof getCosts>;
const ICONS: Readonly<Record<string, IconName>> = {
  green: "bean",
  bags_labels: "bag",
  postage: "truck",
  postage_own: "truck",
  fees: "card",
  rent: "house",
  wages: "people",
  power_gas: "bolt",
  repairs: "gear",
  equipment: "gear",
  software: "globe",
  phone_internet: "phone",
  cleaning: "trash",
  accountant: "doc",
  insurance: "doc",
  license: "doc",
  marketing: "star",
  owner_pay: "wallet",
};
const MOST_KINDS = 5;
const MOST_PAYMENTS = 12;

/** What the month cost, and what was paid last (6.9). */
export function CostsPage({ month: asked = "" }: { readonly month?: string }) {
  const { shop, work, can } = useShop();
  const [month, setMonth] = useState(asked || work.today.slice(0, 7));
  const shape = useShape();
  const isPhone = shape === "phone";
  const scale = useScale();
  const of = useAsk(getCosts, { params: { shop }, query: { month } }, { keep: true, fresh: 60 });
  const page = of.data;
  const right = page ? <Lists page={page} /> : null;
  return (
    <Pane
      title={page ? `Costs in ${w.monthName(`${page.month}-01`)}` : "Costs"}
      home={paths.numbers}
      gap={14}
      wide
      onRefresh={() => of.refetch()}
      right={
        isPhone && can.manager ? (
          <Round icon="camera" label="Photo of a receipt" to={paths.receipt()} />
        ) : undefined
      }
      {...(shape === "wide" && right ? { aside: right } : {})}
    >
      <Loaded of={of} needs="Your costs">
        {(p) => (
          <>
            <Box row wrap at="end" spread="between" gap={12}>
              <Box>
                <Num size={isPhone ? 56 : 104 * scale}>{whole(p.total)}</Num>
                <Usual page={p} />
              </Box>
              <Turn older={p.older} newer={p.newer} onTurn={setMonth} what="month" />
            </Box>
            <Kinds page={p} />
            {shape === "wide" ? null : right}
          </>
        )}
      </Loaded>
    </Pane>
  );
}

/** What it is compared with: whole months, or the same days of them while this one goes on. */
function Usual({ page: p }: { readonly page: Costs }) {
  const { work } = useShop();
  const usual = p.isOver ? p.usual : p.usualSoFar;
  if (usual === null) return null;
  return (
    <T k="small" tone="soft">
      {`Usual ${p.isOver ? "in a month" : `by the ${w.ordinal(Number(work.today.slice(8)))}`}: ${whole(usual)}`}
    </T>
  );
}

/** Each of the largest has a color of its own, or the bar and the lines under it would not belong together. */
function colorsOf(kinds: readonly string[]): Readonly<Record<string, string>> {
  const free = Object.values(COST_COLORS).filter((x) => !kinds.some((k) => COST_COLORS[k] === x));
  return Object.fromEntries(kinds.map((k) => [k, COST_COLORS[k] ?? free.shift() ?? REST]));
}

/** What it was paid for, the largest first. A phone shows signs, a tablet a bar with the same colors as the lines. */
function Kinds({ page: p }: { readonly page: Costs }) {
  const isPhone = useShape() === "phone";
  const all = p.kinds.filter((k) => k.cents > 0).sort((a, b) => b.cents - a.cents);
  const [first, others] = [all.slice(0, MOST_KINDS), all.slice(MOST_KINDS)];
  const rest = others.reduce((n, k) => n + k.cents, 0);
  const colors = colorsOf(first.map((k) => k.category));
  if (all.length === 0) return <T tone="soft">{`Nothing paid in ${w.monthName(`${p.month}-01`)} yet.`}</T>;
  return (
    <>
      {isPhone ? null : (
        <PartsBar
          h={16}
          parts={[
            ...first.map((k) => ({ key: k.category, part: k.cents, color: colors[k.category] ?? REST })),
            { key: "rest", part: rest, color: REST },
          ]}
        />
      )}
      <Rows inset={isPhone ? 62 : 38}>
        {first.map((k) => (
          <Row
            key={k.category}
            title={w.costName(k.category)}
            end={whole(k.cents)}
            {...(k.usual !== null && k.cents > k.usual * 1.25 ? { sub: `Usual is ${whole(k.usual)}` } : {})}
            picture={
              isPhone ? (
                <Tile icon={ICONS[k.category] ?? "dollar"} />
              ) : (
                <Dot color={colors[k.category] ?? REST} size={12} />
              )
            }
          />
        ))}
        {rest > 0 ? (
          <Row
            title="The rest"
            end={whole(rest)}
            picture={isPhone ? <Tile icon="more" /> : <Dot color={REST} size={12} />}
          />
        ) : null}
      </Rows>
    </>
  );
}

const CAME = {
  photo: "A photo waits for your yes",
  email: "An invoice came by email",
  upload: "A file waits for your yes",
};
/** "Prairie Boxes, $64.20. Is that right?" */
function readSoFar(x: Costs["waiting"][number]): string {
  const known = [x.from, x.cents === null ? null : w.usd(x.cents)].filter(Boolean).join(", ");
  return known ? `${w.closeSentence(known)} Is that right?` : "We could not read it";
}
function Lists({ page: p }: { readonly page: Costs }) {
  const { shop, work, can } = useShop();
  const shape = useShape();
  const later = useReceiptsLater(shop);
  return (
    <>
      {later > 0 ? (
        <Hint icon="noSignal">
          {`${w.sentence(w.count(later, "receipt"))} ${later === 1 ? "waits" : "wait"} on this device for a signal, and ${later === 1 ? "goes" : "go"} out by ${later === 1 ? "itself" : "themselves"}.`}
        </Hint>
      ) : null}
      {p.waiting.length > 0 && can.manager ? (
        <Rows inset={62}>
          {p.waiting.map((x) => (
            <Row
              key={x.id}
              title={CAME[x.cameBy]}
              sub={readSoFar(x)}
              picture={<Tile icon={x.cameBy === "email" ? "mail" : "receipt"} shade="amber" />}
              to={paths.receipt(x.id)}
            />
          ))}
        </Rows>
      ) : null}
      {p.bankWaits > 0 && can.manager ? (
        <Rows inset={62}>
          <Row
            title={`${w.sentence(w.count(p.bankWaits, "payment"))} from the bank`}
            sub="What were they for?"
            picture={<Tile icon="card" shade="amber" />}
            to={paths.web("/costs/bank")}
          />
        </Rows>
      ) : null}
      {p.payments.length > 0 ? (
        <Rows title="Last ones" inset={62}>
          {p.payments.slice(0, MOST_PAYMENTS).map((x) => (
            <Row
              key={x.id}
              title={x.note ? `${x.paidTo}, ${w.goesOn(x.note)}` : x.paidTo}
              sub={`${w.day(x.on, work.today)}${x.receiptId ? ", with a photo" : ""}`}
              end={w.usd(x.cents)}
              picture={<Tile icon="receipt" />}
              {...(x.receiptId
                ? { to: paths.receipt(x.receiptId) }
                : can.manager
                  ? { to: paths.web(`/costs/add?id=${x.id}`) }
                  : {})}
            />
          ))}
        </Rows>
      ) : null}
      {shape !== "phone" && can.manager ? (
        <Button large icon="camera" to={paths.receipt()}>
          Photo of a receipt
        </Button>
      ) : null}
      <Rows inset={62}>
        <Row
          title="Rent, wages, and all that comes back"
          sub="On the website"
          picture={<Tile icon="globe" />}
          to={paths.web("/costs/regular")}
        />
      </Rows>
    </>
  );
}
