import { type AnswerOf, getPayouts, getStatement } from "@eightblocks/contracts";
import { useAsk, useAskAll } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND, Row, Rows, Sums } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { useChosenInside } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Badge, Hint, More, Num, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { printStatement } from "../print/statement";
import { useShop } from "../shop/shop";
import { type Statement, sumsOf } from "./statement";

type Payouts = AnswerOf<typeof getPayouts>;
type Line = Payouts["payouts"][number];

const isMoving = (x: Line): boolean => x.status === "sent" || x.status === "planned";
const subOf = (x: Line): string =>
  x.status === "failed"
    ? "Your bank sent it back"
    : `${w.count(x.orders, "order")}${isMoving(x) ? ", on its way" : ""}`;

/** What we sent to the bank, and what comes next (6.10). On a tablet the newest one stands open beside it. */
export function PayoutsPage() {
  const { shop, work } = useShop();
  const [from, setFrom] = useState<readonly string[]>([]);
  const query = (before?: string) => ({ params: { shop }, query: before ? { before } : {} });
  const of = useAsk(getPayouts, query(), { keep: true, fresh: 60 });
  const older = useAskAll(getPayouts, from.map(query), { fresh: 60 });
  const isWide = useShape() === "wide";
  const [chosen, setChosen] = useState<string | null>(null);
  useChosenInside("numbers", chosen ? paths.payout(chosen) : null);
  const all = [...(of.data?.payouts ?? []), ...older.flatMap((p) => p.payouts)];
  const shown = chosen ?? all[0]?.id ?? null;
  const last = older.at(-1) ?? of.data;
  const end = all.at(-1)?.from;
  return (
    <Pane
      title="Payouts"
      home={paths.numbers}
      gap={12}
      wide
      onRefresh={() => of.refetch()}
      {...(isWide && shown ? { aside: <OneStatement key={shown} id={shown} /> } : {})}
    >
      <Loaded of={of} needs="Your payouts">
        {(p) => (
          <>
            <Failed page={p} />
            <Now page={p} hasOwnPage={!isWide} />
            {all.length > 0 ? (
              <Rows>
                {all.map((x) => (
                  <Row
                    key={x.id}
                    title={w.dateName(x.arrivesOn)}
                    sub={subOf(x)}
                    subTone={x.status === "failed" ? "danger" : "soft"}
                    end={w.usd(x.cents)}
                    {...(isWide
                      ? { onPress: () => setChosen(x.id), shown: x.id === shown }
                      : { to: paths.payout(x.id) })}
                  />
                ))}
              </Rows>
            ) : (
              <T tone="soft">
                {p.next.cents > 0
                  ? `The first one comes on ${w.longDay(p.next.on).replace(/, \d{4}$/, "")}.`
                  : "The first one comes after somebody has picked up their coffee."}
              </T>
            )}
            <More
              onPress={
                last?.more && end && older.length === from.length ? () => setFrom([...from, end]) : null
              }
            />
            {p.tax && p.shopFilesTax ? (
              <Hint icon="receipt">
                {`Sales tax for ${w.periodShort(p.tax.from, p.tax.until)}: ${w.usd(p.tax.cents)}, ${p.tax.sentOn <= work.today ? "sent to you" : "arrives"} on ${w.day(p.tax.sentOn, work.today)}.`}
              </Hint>
            ) : null}
            <Rows inset={62}>
              <Row
                title="Tax form and the whole year"
                sub="On the website"
                picture={<Tile icon="globe" />}
                to={paths.web("/payouts")}
              />
            </Rows>
          </>
        )}
      </Loaded>
    </Pane>
  );
}

function Failed({ page: p }: { readonly page: Payouts }) {
  const [newest] = p.payouts;
  if (newest?.status !== "failed") return null;
  return (
    <Hint
      icon="warning"
      shade="red"
      end={
        <Button kind="soft" small narrow to={paths.web("/payouts")}>
          Look at it
        </Button>
      }
    >
      {`Your bank sent ${w.usd(newest.cents)} back.${newest.failed ? ` It says: “${newest.failed}”` : ""} The money is safe and waits for you.`}
    </Hint>
  );
}

/** What is on its way. When nothing is: what has come together for the next one. */
function Now({ page: p, hasOwnPage }: { readonly page: Payouts; readonly hasOwnPage: boolean }) {
  const { c } = useLook();
  const { work } = useShop();
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const [newest] = p.payouts;
  const moving = newest && isMoving(newest) ? newest : null;
  const next = nextWords(p.next, work.today);
  const card = moving
    ? {
        title: "On its way",
        cents: moving.cents,
        text: `For ${w.count(moving.orders, "order")} that people got from ${w.daysInFull(moving.from, moving.until)}. It is there on ${w.day(moving.arrivesOn, work.today)}.`,
      }
    : { title: next.title, cents: p.next.cents, text: next.text };
  return (
    <>
      <Box gap={8} p={isPhone ? 18 : 24} round={CARD_ROUND} bg={c.now}>
        <Box row wrap spread="between" gap={10} style={{ rowGap: 0 }}>
          <T k="small" color={c.softNow}>
            {card.title}
          </T>
          {p.bankLast4 ? (
            <T k="small" color={c.softNow}>
              {`Bank ending ${p.bankLast4}`}
            </T>
          ) : null}
        </Box>
        <Num size={isPhone ? 56 : 84 * scale} color={c.onNow}>
          {w.usd(card.cents)}
        </Num>
        <T k="small" color={c.softNow}>
          {card.text}
        </T>
        {moving && hasOwnPage ? (
          <Button kind="white" small narrow to={paths.payout(moving.id)}>
            Order by order
          </Button>
        ) : null}
        {p.bankReady ? null : (
          <Button kind="white" to={paths.web("/payouts")}>
            Connect your bank
          </Button>
        )}
      </Box>
      {moving && (p.next.cents !== 0 || p.next.waiting > 0) ? (
        <Rows>
          <Row title={next.title} sub={next.text} end={w.usd(p.next.cents)} />
        </Rows>
      ) : null}
    </>
  );
}
function nextWords(next: Payouts["next"], today: string): { readonly title: string; readonly text: string } {
  const waiting =
    next.waiting > 0
      ? ` ${w.sentence(w.count(next.waiting, "order"))} ${next.waiting === 1 ? "counts once it is" : "count once they are"} picked up or delivered.`
      : "";
  return next.cents < 0
    ? {
        title: "Comes off your next payout",
        text: `A refund for a mistake came after your last payout. You never have to pay it in.${waiting}`,
      }
    : { title: `Next, on ${w.day(next.on, today)}`, text: `So far.${waiting}` };
}

/** One payout, to the cent (6.11). */
export function PayoutPage({ id = "" }: { readonly id?: string }) {
  const { shop, work } = useShop();
  const of = useAsk(getStatement, { params: { shop, id } }, { keep: true });
  const s = of.data;
  return (
    <Pane
      title={s ? w.longDay(s.payout.arrivesOn).replace(/, \d{4}$/, "") : "One payout"}
      home={paths.payouts}
      gap={12}
      onRefresh={() => of.refetch()}
      right={s ? printIt(s, work.name) : undefined}
    >
      <Loaded of={of} needs="This payout">
        {(statement) => <Shown statement={statement} />}
      </Loaded>
    </Pane>
  );
}
/** The button itself and no component: a page has to see what stands in its corner (kit/pane.tsx). */
const printIt = (statement: Statement, shop: string) => (
  <Button kind="soft" small narrow icon="printer" onPress={() => void printStatement({ statement, shop })}>
    PDF
  </Button>
);

function OneStatement({ id }: { readonly id: string }) {
  const { shop, work } = useShop();
  const of = useAsk(getStatement, { params: { shop, id } }, { keep: true });
  return (
    <Loaded of={of} needs="This payout">
      {(s) => (
        <>
          <Box row spread="between" gap={12}>
            <T k="h1">{w.longDay(s.payout.arrivesOn).replace(/, \d{4}$/, "")}</T>
            {printIt(s, work.name)}
          </Box>
          <Shown statement={s} />
        </>
      )}
    </Loaded>
  );
}

const BROUGHT = {
  yours: "Your own customer",
  first: "First order, we brought them",
  again: "Repeat order",
} as const;

function Shown({ statement: s }: { readonly statement: Statement }) {
  const { worksThere } = useShop();
  const isPhone = useShape() === "phone";
  const { c } = useLook();
  return (
    <>
      {isPhone ? <Num size={56}>{w.usd(s.payout.cents)}</Num> : null}
      {s.payout.status === "failed" ? <Badge shade="red">Your bank sent it back</Badge> : null}
      <Sums lines={sumsOf(s)} />
      {s.orders.length > 0 ? (
        <Rows>
          {s.orders.map((o) => (
            <Row
              key={o.number}
              title={o.customer ?? o.number}
              sub={`${o.coffee}. ${BROUGHT[o.kind]}`}
              end={w.usd(o.cents)}
              {...(worksThere ? { to: paths.order(o.number) } : {})}
            />
          ))}
        </Rows>
      ) : null}
      {s.taxKeptUntil ? (
        <Press to={paths.web("/tax")} style={{ paddingVertical: 8 }}>
          <T k="small" color={c.link}>
            {`${w.usd(s.taxCents)} of sales tax is set aside for you until ${w.monthDay(s.taxKeptUntil)}.`}
          </T>
        </Press>
      ) : null}
    </>
  );
}
