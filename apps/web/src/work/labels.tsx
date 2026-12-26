"use client";

import { askToCollect, type BoxToShip, cancelLabel, listBoxes, printLabels } from "@hereabouts/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Icon,
  Inline,
  Muted,
  Note,
  Panel,
  Row,
  Rule,
  Split,
  Stack,
  Table,
  Toggle,
} from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

const GRAMS_PER_OUNCE = 28.349523125;
/** The printer gets the size of a label. On letter paper the browser puts it on a sheet of its own. */
const LabelPaper = () => <style>{"@page { size: 4in 6in; margin: 0; }"}</style>;
type Collect = { readonly on: string; readonly boxes: number } | null;

const whoPays = (b: BoxToShip): string =>
  b.paidBy === "customer"
    ? w.usd(b.cents)
    : b.paidBy === "platform"
      ? "We pay it"
      : `${w.usd(b.cents)}, yours`;

/** Somebody else opens these boxes (Web 12.9). */
const GiftBoxes = ({
  shop,
  count,
  of,
}: {
  readonly shop: string;
  readonly count: number;
  readonly of: number;
}) => (
  <Note
    title={
      of === 1
        ? "This box is a gift"
        : count === 1
          ? "One of these is a gift"
          : `${w.sentence(w.numberWord(count))} of these are gifts`
    }
  >
    <span>
      A card goes in the box, and nothing with a price.{" "}
      <Inline to={paths.shop(shop, "cards")}>Print {count === 1 ? "the card" : "the cards"}</Inline>
    </span>
  </Note>
);

/** Boxes that go out today, with the weight we worked out (Web 7.12). */
export function LabelsPage({
  shop,
  today,
  boxes,
  collect,
}: {
  readonly shop: string;
  readonly today: string;
  readonly boxes: readonly BoxToShip[];
  readonly collect: Collect;
}) {
  const router = useRouter();
  const open = boxes.filter((b) => b.status !== "label");
  const [left, setLeft] = useState<readonly string[]>([]);
  const [weights, setWeights] = useState<Readonly<Record<string, string>>>({});
  const [fetch, setFetch] = useState(false);
  const [test, setTest] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const chosen = open.filter((b) => !left.includes(b.number));
  const gifts = open.filter((b) => b.isGift).length;
  const ounces = (b: BoxToShip): string => weights[b.number] ?? String(b.ounces);
  const sum = chosen.filter((b) => b.paidBy === "customer").reduce((n, b) => n + b.cents, 0);

  const tick = (b: BoxToShip) => (
    <Check
      key="tick"
      checked={!left.includes(b.number)}
      onChange={() =>
        setLeft(left.includes(b.number) ? left.filter((n) => n !== b.number) : [...left, b.number])
      }
      aria-label={`${b.number}, print the label for ${b.name}`}
    >
      {b.number}
    </Check>
  );
  const weigh = (b: BoxToShip) => (
    <label key="weight" className="ounces">
      <input
        aria-label={`Weight of ${b.number} in ounces`}
        inputMode="decimal"
        value={ounces(b)}
        onChange={(e) => {
          setWeights({ ...weights, [b.number]: e.target.value });
          setWrong("");
        }}
      />
      oz
    </label>
  );

  const print = () => {
    const parsed = chosen.map((b) => ({ b, oz: Number(ounces(b).replace(",", ".")) }));
    const bad = parsed.find((p) => !Number.isFinite(p.oz) || p.oz < 1 || p.oz > 1050);
    if (bad) return setWrong(`What does the box for ${bad.b.name} weigh, in ounces?`);
    void run(
      async () => {
        await askApi(printLabels, {
          params: { shop },
          body: {
            boxes: parsed.map(({ b, oz }) => ({
              number: b.number,
              // Untouched it stays the weight of the bags, which we know to the gram.
              grams: weights[b.number] === undefined ? b.grams : Math.round(oz * GRAMS_PER_OUNCE),
            })),
          },
        });
        router.push(paths.shop(shop, "labels/printed", { now: "1", ...(fetch ? { collect: "1" } : {}) }));
      },
      (error) =>
        error.code === "helper_silent"
          ? "USPS does not answer right now. Please try again in a minute."
          : null,
    );
  };
  const printTest = () => {
    flushSync(() => setTest(true));
    window.print();
    setTest(false);
  };

  return (
    <>
      <Stack gap={24}>
        {gifts > 0 ? <GiftBoxes shop={shop} count={gifts} of={open.length} /> : null}
        <Table
          caption="Boxes without a label"
          columns={[
            { name: "Order", width: "15%" },
            { name: "To", width: "24%" },
            { name: "Bag", width: "25%" },
            { name: "Weight", width: "13%" },
            { name: "Service", width: "14%" },
            { name: "Label", right: true },
          ]}
          rows={open.map((b) => {
            const town = `${b.name}, ${b.town}`;
            const bag = `${b.coffees}${b.isGift ? ", a gift" : ""}${b.cameBack ? ", goes out again" : ""}`;
            return {
              key: b.number,
              cells: [tick(b), town, bag, weigh(b), "USPS Ground Advantage", whoPays(b)],
              phone: {
                title: tick(b),
                sub: `${town}. ${bag}. ${whoPays(b)}`,
                action: weigh(b),
              },
            };
          })}
          foot={[w.count(chosen.length, "label"), "", "", "", "", w.usd(sum)]}
        />
        <Split
          width={380}
          side={
            <Panel>
              <Stack gap={10}>
                {collect ? (
                  <Stack gap={2}>
                    <strong>The mail comes for them</strong>
                    <Muted>
                      On {w.day(collect.on, today)}, for {w.count(collect.boxes, "box", "boxes")}. Free.
                    </Muted>
                  </Stack>
                ) : (
                  <Toggle
                    label="Ask the mail carrier to collect"
                    sub="Free, with the next mail"
                    on={fetch}
                    onChange={setFetch}
                  />
                )}
                <Rule />
                <Muted size={14}>
                  Labels are paid from the shipping customers were charged. They do not touch your coffee
                  money.
                </Muted>
              </Stack>
            </Panel>
          }
        >
          <Stack gap={12}>
            <Row gap={10} wrap>
              <Button full="phone" busy={busy} disabled={chosen.length === 0} onClick={print}>
                <Icon name="print" size={18} />
                Print {w.count(chosen.length, "label")}
              </Button>
              <Button look="second" full="phone" onClick={printTest}>
                Print one test page
              </Button>
            </Row>
            <Wrong>{wrong}</Wrong>
            <Muted as="p">
              4 × 6 labels or plain paper. Customers get a tracking link when USPS scans the box.
            </Muted>
            <Muted as="p">
              We worked out the weights from the bags, in a padded mailer. If your box is heavier, change it
              before you print, because USPS weighs every box.
            </Muted>
          </Stack>
        </Split>
      </Stack>
      {test ? (
        <div className="label-sheet print-part">
          <LabelPaper />
          <div className="label-sheet__test">
            <strong>Test page</strong>
            <span>If this frame fits your label, the real ones will too.</span>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** The labels come from USPS a moment later. Then they go to the printer (Web 7.19). */
export function LabelsPrinted({
  shop,
  today,
  timeZone,
  first,
  firstCollect,
  printNow,
  collectNow,
}: {
  readonly shop: string;
  readonly today: string;
  readonly timeZone: string;
  readonly first: readonly BoxToShip[];
  readonly firstCollect: Collect;
  readonly printNow: boolean;
  readonly collectNow: boolean;
}) {
  const router = useRouter();
  const [boxes, setBoxes] = useState(first);
  const [collect, setCollect] = useState(firstCollect);
  const [only, setOnly] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<readonly string[]>([]);
  const printed = useRef(!printNow);
  const asked = useRef(!collectNow || firstCollect !== null);
  const { busy, wrong, run } = useCall();
  const waiting = boxes.some((b) => b.status === "buying");
  const done = boxes.filter((b) => b.status === "label" && b.labelUrl);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(async () => {
      try {
        const now = await askApi(listBoxes, { params: { shop } });
        setBoxes(now.boxes.filter((b) => b.status !== "none"));
      } catch {
        // The next round asks again.
        setBoxes([...boxes]);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [waiting, boxes, shop]);

  const call = () =>
    run(
      async () => setCollect(await askApi(askToCollect, { params: { shop } })),
      (error) =>
        error.code === "helper_silent" ? "USPS does not answer right now. Please try again." : null,
    );
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the last label is there
  useEffect(() => {
    if (waiting || done.length === 0) return;
    if (!asked.current) {
      asked.current = true;
      void call();
    }
    if (!printed.current && done.every((b) => loaded.includes(b.number))) {
      printed.current = true;
      window.print();
    }
  }, [waiting, done.length, loaded]);

  const again = (number: string | null) => {
    flushSync(() => setOnly(number));
    window.print();
    setOnly(null);
  };
  const takeAway = (number: string) =>
    run(
      async () => {
        await askApi(cancelLabel, { params: { shop, number } });
        setBoxes(boxes.filter((b) => b.number !== number));
        router.refresh();
      },
      (error) => (error.code === "too_late" ? "USPS has scanned this box already." : null),
    );

  return (
    <>
      <Stack gap={28}>
        <Table
          caption="Labels"
          columns={[
            { name: "Order", width: "18%" },
            { name: "To", width: "30%" },
            { name: "Label", width: "24%" },
            { name: <span className="sr-only">Print again or cancel</span> },
          ]}
          rows={boxes.map((b) => ({
            key: b.number,
            cells: [
              <Inline key="n" to={paths.shop(shop, `orders/${b.number}`)}>
                {b.number}
              </Inline>,
              `${b.name}, ${b.town}`,
              b.status === "label" && b.printedAt
                ? `Printed ${w.time(b.printedAt, timeZone)}`
                : "USPS is making it",
              <Row key="a" gap={8} wrap>
                <Button
                  look="second"
                  small
                  disabled={!b.labelUrl}
                  onClick={() => again(b.number)}
                  aria-label={`Print again, ${b.name}`}
                >
                  Print again
                </Button>
                <Button
                  look="quiet"
                  small
                  disabled={busy || b.status !== "label"}
                  onClick={() => takeAway(b.number)}
                  aria-label={`Cancel it, ${b.name}`}
                >
                  Cancel it
                </Button>
              </Row>,
            ],
          }))}
        />
        <Note title="Customers hear it when USPS scans the box">
          <span>
            {collect
              ? `The mail comes for ${w.count(collect.boxes, "box", "boxes")} on ${w.day(collect.on, today)}. Put them where your mail carrier finds them.`
              : "Drop the boxes off today, or let USPS collect them with the next mail."}
          </span>
        </Note>
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          {collect ? null : (
            <Button full="phone" busy={busy} disabled={waiting || done.length === 0} onClick={call}>
              Ask USPS to collect them
            </Button>
          )}
          {done.length > 1 ? (
            <Button look="second" full="phone" onClick={() => again(null)}>
              Print all again
            </Button>
          ) : null}
          <ButtonLink look="second" full="phone" to={paths.shop(shop)}>
            Back to today
          </ButtonLink>
        </Row>
      </Stack>
      <div className="label-sheet print-part" aria-hidden="true">
        <LabelPaper />
        {done
          .filter((b) => only === null || b.number === only)
          .map((b) => (
            <img
              key={b.number}
              src={b.labelUrl ?? ""}
              alt=""
              onLoad={() => setLoaded((l) => (l.includes(b.number) ? l : [...l, b.number]))}
              onError={() => setLoaded((l) => (l.includes(b.number) ? l : [...l, b.number]))}
            />
          ))}
      </div>
    </>
  );
}
