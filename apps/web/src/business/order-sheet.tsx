"use client";

import { type OrderSheet, type PricedSheet, placeBusinessOrder, priceSheet } from "@eightblocks/contracts";
import { STOP_LATE_DAYS } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Icon,
  Muted,
  Note,
  Row,
  Segments,
  Select,
  Stack,
  Stepper,
  Table,
  Text,
  TextArea,
  TextLink,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Coffee = OrderSheet["coffees"][number];
type Bags = Readonly<Record<string, number>>;
const WAIT_MS = 250;
const MOST_BAGS = 200;

const wanted = (bags: Bags) =>
  Object.entries(bags).flatMap(([rowId, n]) => (n > 0 ? [{ rowId, bags: n }] : []));

/** The order sheet (Web 13.11): one order and one invoice, for any number of roasters. */
export function Sheet({
  company,
  sheet: s,
  roaster: first,
  open,
}: {
  readonly company: string;
  readonly sheet: OrderSheet;
  /** They came from this roaster's line. */
  readonly roaster: string | null;
  /** False: an invoice of ours is too late. Everything can be looked at. */
  readonly open: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const hasUsual = s.coffees.some((c) => c.usual);
  const [show, setShow] = useState<"usual" | "all">(hasUsual && !first ? "usual" : "all");
  const [roaster, setRoaster] = useState(first ?? "");
  const [bags, setBags] = useState<Bags>({});
  const [words, setWords] = useState("");
  const [wantsWords, setWantsWords] = useState(false);
  const [priced, setPriced] = useState<PricedSheet | null>(null);
  const [placed, setPlaced] = useState<readonly { readonly number: string; readonly asks: boolean }[] | null>(
    null,
  );
  const [isGone, setGone] = useState(false);
  const lines = wanted(bags);

  // The server knows the tax, the next roast and the day on which it leaves.
  const round = useRef(0);
  const look = useCallback(
    async (next: Bags) => {
      const mine = ++round.current;
      if (wanted(next).length === 0) return setPriced(null);
      const answer = await askApi(priceSheet, { params: { company }, body: { lines: wanted(next) } });
      if (mine === round.current) setPriced(answer);
    },
    [company],
  );
  useEffect(() => {
    if (wanted(bags).length === 0) {
      round.current++;
      setPriced(null);
      return;
    }
    const wait = setTimeout(() => {
      look(bags).catch(() => setWrong("We could not work out the total. Change a number and we try again."));
    }, WAIT_MS);
    return () => clearTimeout(wait);
  }, [bags, look, setWrong]);

  const set = (rowId: string, n: number) => {
    setWrong("");
    setPlaced(null);
    setPriced(null);
    setBags((b) => ({ ...b, [rowId]: n }));
  };
  const again = () => {
    const there = s.last.filter((l) => s.coffees.some((c) => c.rowId === l.rowId));
    setGone(there.length < s.last.length);
    setPlaced(null);
    setPriced(null);
    setBags(Object.fromEntries(there.map((l) => [l.rowId, l.bags])));
  };
  const place = () => {
    if (!priced) return;
    void run(
      async (key) => {
        const { orders } = await askApi(
          placeBusinessOrder,
          {
            params: { company },
            body: { lines, totalCents: priced.totalCents, words: words.trim() || null },
          },
          { key },
        );
        setPlaced(orders);
        setBags({});
        setWords("");
        setWantsWords(false);
        router.refresh();
        window.scrollTo({ top: 0 });
      },
      (error) => {
        if (error.code === "total_changed") {
          void look(bags);
          return "The total has changed since you looked. Here is the new one.";
        }
        if (error.code === "unpaid_bill")
          return `An invoice is more than ${w.span(STOP_LATE_DAYS)} late. Pay it first.`;
        if (error.code === "roast_closed" || error.code === "sold_out" || error.code === "too_late") {
          router.refresh();
          void look(bags).catch(() => undefined);
          return "A coffee has changed since you looked. Please look at the days once more.";
        }
        return null;
      },
    );
  };

  const shops = [...new Map(s.coffees.map((c) => [c.shop.slug, c.shop.name]))];
  // Whatever is in the order stays in view, also when it is not in this list.
  const seen = (c: Coffee): boolean =>
    (bags[c.rowId] ?? 0) > 0 || (show === "usual" ? c.usual : roaster === "" || c.shop.slug === roaster);
  const rows = s.coffees.filter(seen);
  const asks = [...new Set((priced?.orders ?? []).filter((o) => o.asks).map((o) => o.shop.name))];
  const count = lines.reduce((n, l) => n + l.bags, 0);

  return (
    <Stack gap={[22, 28]}>
      {placed ? (
        <Note kind="calm" title={placed.length === 1 ? "Your order is in" : "Your orders are in"}>
          <span>
            {placed.some((o) => o.asks)
              ? "A roaster that you are new to says yes first. You get an email with the answer, and nothing is owed before that."
              : "You get an email with everything. It stands on your invoice on the day it leaves."}
          </span>
          <Row gap={14} wrap>
            {placed.map((o) => (
              <TextLink key={o.number} size={15} to={paths.business(company, `orders/${o.number}`)}>
                Order {o.number}
              </TextLink>
            ))}
          </Row>
        </Note>
      ) : null}
      {s.coffees.length === 0 ? null : (
        <Row between wrap gap={12} className="sheet-tools">
          {hasUsual ? (
            <Segments
              label="Which coffees"
              value={show}
              onChange={setShow}
              options={[
                { value: "usual", label: "What we usually buy" },
                { value: "all", label: "Everything" },
              ]}
            />
          ) : (
            <span />
          )}
          <Row gap={12} wrap align="end">
            {show === "all" && shops.length > 1 ? (
              <Select
                label="Roaster"
                hideLabel
                value={roaster}
                onChange={(e) => setRoaster(e.target.value)}
                options={[
                  { value: "", label: "All roasters" },
                  ...shops.map(([value, label]) => ({ value, label })),
                ]}
              />
            ) : null}
            {s.last.length > 0 ? (
              <Button look="second" onClick={again}>
                <Icon name="repeat" size={18} />
                Same as last time
              </Button>
            ) : null}
          </Row>
        </Row>
      )}
      {isGone ? (
        <Note kind="look" title="Something is not on the list anymore">
          <span>One coffee of your last order is gone. The rest stands below.</span>
        </Note>
      ) : null}
      {rows.length === 0 ? (
        <Muted size={16}>
          {s.coffees.length === 0
            ? "No roaster brings 5 lb bags to your address yet."
            : "Nothing here. Look at everything instead."}
        </Muted>
      ) : (
        <Table
          cards
          caption="Coffees for businesses"
          columns={[
            { name: "Coffee", width: "26%" },
            { name: "Roaster", width: "24%" },
            { name: "5 lb bag", right: true, width: "13%" },
            { name: "How many", width: "21%" },
            { name: "Total", right: true },
          ]}
          rows={rows.map((c) => {
            const n = bags[c.rowId] ?? 0;
            const [next] = c.roasts;
            return {
              key: c.rowId,
              cells: [
                <span key="name" className="stack" style={{ gap: 2 }}>
                  {c.name}
                  <Muted size={14}>
                    {c.isTheirs ? "Made for you. " : ""}
                    {next ? `Roasts ${w.day(next.on, s.today)}` : "No roast planned yet"}
                  </Muted>
                </span>,
                c.shop.name,
                w.price(c.priceCents),
                <Stepper
                  key="how-many"
                  label={`${c.name}, ${c.shop.name}`}
                  min={0}
                  max={open && next ? MOST_BAGS : 0}
                  value={n}
                  onChange={(v) => set(c.rowId, v)}
                />,
                w.usd(n * c.priceCents),
              ],
            };
          })}
        />
      )}
      {asks.length > 0 || wantsWords ? (
        <TextArea
          label={
            asks.length > 0 ? `Tell ${w.list(asks.map(w.shortShop))} who you are` : "A note for the roaster"
          }
          help={
            asks.length > 0
              ? "They say yes to a new business once. A sentence about you helps."
              : "It goes to every roaster in this order."
          }
          optional
          rows={3}
          maxLength={500}
          value={words}
          onChange={(e) => setWords(e.target.value)}
        />
      ) : count > 0 ? (
        <div>
          <button type="button" className="link" onClick={() => setWantsWords(true)}>
            Add a note for the roaster
          </button>
        </div>
      ) : null}
      {count > 0 ? (
        <div className="sheet-sum">
          <Stack gap={4}>
            <span aria-live="polite">
              <Text strong>
                {priced
                  ? `${w.inPounds(count)}, ${w.usd(priced.totalCents)}${priced.taxCents > 0 ? ` with ${w.usd(priced.taxCents)} of sales tax` : ", no sales tax"}`
                  : `${w.inPounds(count)}. One moment…`}
              </Text>
            </span>
            {priced ? (
              <Muted size={15}>
                {priced.orders
                  .map((o) => `${w.whoLeaves(w.shortShop(o.shop.name), o.way, o.goesOutOn, s.today)}.`)
                  .join(" ")}
              </Muted>
            ) : null}
          </Stack>
          <Button full="phone" busy={busy} disabled={!priced || !open} onClick={place}>
            {priced ? `Place order, ${w.usd(priced.totalCents)}` : "Place order"}
          </Button>
        </div>
      ) : null}
      <Wrong>{wrong}</Wrong>
      {s.coffees.length === 0 ? (
        <div>
          <ButtonLink look="second" to={paths.business(company, "roasters")}>
            Look at the roasters
          </ButtonLink>
        </div>
      ) : null}
    </Stack>
  );
}
