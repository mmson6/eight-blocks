"use client";

import {
  type AnswerOf,
  askToCollect,
  type BoxToShip,
  cancelLabel,
  type LabelNow,
  listBoxes,
  printLabels,
} from "@eightblocks/contracts";
import { labelOf, needsLabel } from "@eightblocks/core/live";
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
  State,
  Table,
  Toggle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { NextMail } from "./next-mail";

const GRAMS_PER_OUNCE = 28.349523125;
/** The printer gets the size of a label. On letter paper the browser puts it on a sheet of its own. */
const LabelPaper = () => <style>{"@page { size: 4in 6in; margin: 0; }"}</style>;
type Collect = { readonly on: string; readonly boxes: number } | null;

const whoPays = (b: BoxToShip): string =>
  b.isTest
    ? "A test, free"
    : b.paidBy === "customer"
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

type Size = AnswerOf<typeof listBoxes>["sizes"][number];
const SIDES = ["length", "width", "height"] as const;
type Sides = Readonly<Record<(typeof SIDES)[number], string>>;
const numberIn = (text: string): number => Number(text.trim().replace(",", "."));
const pounds = (s: Size): string => `up to ${Math.round(s.upToGrams / 453.592)} lb`;

/** What the boxes measure that go out now, one line for each weight. The mail wants to know, and measures them, too. */
const BoxSizes = ({
  sizes,
  sidesOf,
  onType,
}: {
  readonly sizes: readonly Size[];
  readonly sidesOf: (s: Size) => Sides;
  readonly onType: (s: Size, sides: Sides) => void;
}) => (
  <Stack gap={10}>
    <Stack gap={2}>
      <strong>{sizes.length === 1 ? "Your box" : "Your boxes"}, in inches</strong>
      <Muted>
        {sizes.some((s) => s.isOurs)
          ? "We guessed. Please measure yours once, on the outside, because USPS measures them, too."
          : "On the outside, as you typed it the last time."}
      </Muted>
    </Stack>
    {sizes.map((s) => (
      <div key={s.upToGrams} className="box-size">
        <span>{w.sentence(pounds(s))}</span>
        <span className="box-size__sides">
          {SIDES.map((side) => (
            <input
              key={side}
              aria-label={`${w.sentence(side)} of a box ${pounds(s)}, in inches`}
              inputMode="decimal"
              value={sidesOf(s)[side]}
              onChange={(e) => onType(s, { ...sidesOf(s), [side]: e.target.value })}
            />
          ))}
        </span>
      </div>
    ))}
  </Stack>
);

/** What whoever packs has to know about this one (roasters 3.24). */
const HINT: w.Says<LabelNow, [BoxToShip, today: string], string | null> = {
  to_print: () => null,
  late: (now, _, today) => w.shouldHaveLeft(now.leavesOn, today),
  after_all: () => "By mail after all. It stands on the shelf for pickup, so it still needs a box",
  new_address: () => "It came back, and has a new address now",
  is_made: () => null,
  printed: () => null,
  not_scanned: () => "Its label is two days old, and USPS has not seen it. Did it leave?",
  must_stay: (now, b) => {
    const { title, text } = w.keepBoxBack({ why: now.why, name: b.name, stays: b.stays });
    return `${title}. ${text}`;
  },
};
const IS_MADE = "USPS is making it";

/** Boxes that go out today, with the weight we worked out (Web 7.12). */
export function LabelsPage({
  shop,
  today,
  boxes,
  sizes,
  collect,
  mail,
  weighThem,
  labelsWait,
}: {
  readonly shop: string;
  readonly today: string;
  readonly boxes: readonly BoxToShip[];
  readonly sizes: readonly Size[];
  readonly collect: Collect;
  readonly mail: AnswerOf<typeof listBoxes>["mail"];
  /** The last ones were heavier than we had said. */
  readonly weighThem: boolean;
  /** Our partner for labels does not answer. */
  readonly labelsWait: boolean;
}) {
  const router = useRouter();
  const [left, setLeft] = useState<readonly string[]>([]);
  const [weights, setWeights] = useState<Readonly<Record<string, string>>>({});
  const [measured, setMeasured] = useState<Readonly<Record<number, Sides>>>({});
  const [fetch, setFetch] = useState(false);
  const [test, setTest] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const chosen = boxes.filter((b) => needsLabel(b.state) && !left.includes(b.number));
  const gifts = boxes.filter((b) => b.isGift).length;
  const ounces = (b: BoxToShip): string => weights[b.number] ?? String(b.ounces);
  const sum = chosen.filter((b) => b.paidBy === "customer").reduce((n, b) => n + b.cents, 0);
  // Untouched it stays the weight of the bags, which we know to the gram. And never a gram more than somebody typed: 16 oz is one pound,
  // and above it the mail wants the price of two.
  const gramsOf = (b: BoxToShip): number =>
    weights[b.number] === undefined ? b.grams : Math.floor(numberIn(ounces(b)) * GRAMS_PER_OUNCE);
  const usedSizes = sizes.filter((s, n) =>
    chosen.some((b) => gramsOf(b) <= s.upToGrams && gramsOf(b) > (sizes[n - 1]?.upToGrams ?? 0)),
  );
  const sidesOf = (s: Size): Sides =>
    measured[s.upToGrams] ?? { length: `${s.length}`, width: `${s.width}`, height: `${s.height}` };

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
    const bad = chosen.find((b) => {
      const oz = numberIn(ounces(b));
      return !Number.isFinite(oz) || oz < 1 || oz > 1050;
    });
    if (bad) return setWrong(`What does the box for ${bad.name} weigh, in ounces?`);
    const typed = usedSizes
      .filter((s) => measured[s.upToGrams])
      .map((s) => {
        const { length, width, height } = sidesOf(s);
        return {
          s,
          sides: { length: numberIn(length), width: numberIn(width), height: numberIn(height) },
        };
      });
    const flat = typed.find(({ sides }) => !Object.values(sides).every((side) => side > 0 && side <= 108));
    if (flat) return setWrong(`How long, wide and high is your box ${pounds(flat.s)}, in inches?`);
    void run(
      async () => {
        await askApi(printLabels, {
          params: { shop },
          body: {
            boxes: chosen.map((b) => ({ number: b.number, grams: gramsOf(b) })),
            sizes: typed.map(({ s, sides }) => ({ upToGrams: s.upToGrams, ...sides })),
          },
        });
        router.push(paths.shop(shop, "labels/printed", { now: "1", ...(fetch ? { collect: "1" } : {}) }));
      },
      (error) =>
        error.code === "helper_silent"
          ? "USPS does not answer right now. Please try again in a minute."
          : error.details.field === "size"
            ? "USPS does not take a box of this size. Please measure it once more."
            : error.details.why === "batch_stopped"
              ? "One of these is from a batch that was stopped. Please keep it here, and load the page again."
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
        <NextMail shop={shop} today={today} mail={mail} />
        {labelsWait ? (
          <Note kind="look" title="Labels do not work right now">
            <span>We keep trying, and tell you when they do again. You can pack your boxes meanwhile.</span>
          </Note>
        ) : null}
        {weighThem ? (
          <Note kind="look" title="Please weigh them today" live={false}>
            <span>The last ones were heavier than the labels said, and USPS charges for the difference.</span>
          </Note>
        ) : null}
        {gifts > 0 ? <GiftBoxes shop={shop} count={gifts} of={boxes.length} /> : null}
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
          rows={boxes.map((b) => {
            const town = `${b.name}, ${b.town}`;
            const hint = b.isTest
              ? "Your test order. The label has “Test” on it, and no carrier takes it"
              : w.say(HINT, b.state, b, today);
            // Somebody has pressed "Print" for it already, so it is not paid twice.
            const isMade = !needsLabel(b.state);
            const order = isMade ? b.number : tick(b);
            const pays = isMade ? IS_MADE : whoPays(b);
            const without =
              b.stays.length > 0
                ? `, without the ${w.list(b.stays.map(w.shortCoffee))}, which ${b.stays.length === 1 ? "was" : "were"} stopped`
                : "";
            const bag = `${b.coffees}${without}${b.isGift ? ", a gift" : ""}${b.cameBack && !hint ? ", goes out again" : ""}`;
            return {
              key: b.number,
              cells: [
                order,
                town,
                hint ? (
                  <Stack key="bag" gap={2}>
                    <span>{bag}</span>
                    <State tone="look">{hint}</State>
                  </Stack>
                ) : (
                  bag
                ),
                isMade ? `${b.ounces} oz` : weigh(b),
                "USPS Ground Advantage",
                pays,
              ],
              phone: {
                title: order,
                sub: [town, bag, pays, hint].filter(Boolean).join(". "),
                action: isMade ? undefined : weigh(b),
              },
            };
          })}
          foot={[w.count(chosen.length, "label"), "", "", "", "", w.usd(sum)]}
        />
        <Split
          width={380}
          sideFirst
          side={
            <Panel>
              <Stack gap={14}>
                {usedSizes.length > 0 ? (
                  <>
                    <BoxSizes
                      sizes={usedSizes}
                      sidesOf={sidesOf}
                      onType={(s, sides) => {
                        setMeasured({ ...measured, [s.upToGrams]: sides });
                        setWrong("");
                      }}
                    />
                    <Rule />
                  </>
                ) : null}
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

/** A label is there within seconds. After so many rounds the page says that something is wrong, and asks less often. */
const ROUND_MS = 1500;
const PATIENT_ROUNDS = 10;
const SLOW_ROUND_MS = 15_000;

const printedAt = (at: string, timeZone: string, today: string): string =>
  w.dayAt(at, timeZone) === today ? w.time(at, timeZone) : w.dayAndTime(at, timeZone, today);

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
  const [rounds, setRounds] = useState(0);
  const printed = useRef(!printNow);
  const asked = useRef(!collectNow || firstCollect !== null);
  const { busy, wrong, run } = useCall();
  const waiting = boxes.some((b) => b.state.is === "is_made");
  const isSilent = waiting && rounds >= PATIENT_ROUNDS;
  const done = boxes.filter((b) => labelOf(b.state));

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(
      async () => {
        try {
          const now = await askApi(listBoxes, { params: { shop } });
          setBoxes(now.boxes.filter((b) => !needsLabel(b.state)));
        } catch {
          // The next round asks again.
          setBoxes([...boxes]);
        }
        setRounds((n) => n + 1);
      },
      isSilent ? SLOW_ROUND_MS : ROUND_MS,
    );
    return () => window.clearTimeout(timer);
  }, [waiting, isSilent, boxes, shop]);

  // The title counts them as printed once they are there.
  const [hadToWait] = useState(waiting);
  useEffect(() => {
    if (hadToWait && !waiting) router.refresh();
  }, [hadToWait, waiting, router]);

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
        {isSilent ? (
          <Note kind="look" title="Labels do not work right now">
            <span>
              We keep trying, and email you when they are there. You can pack your boxes meanwhile, and
              pickups go on.
            </span>
          </Note>
        ) : null}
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
              w.say(HINT, b.state, b, today) ??
                (b.state.is === "printed" ? `Printed ${printedAt(b.state.at, timeZone, today)}` : IS_MADE),
              <Row key="a" gap={8} wrap>
                <Button
                  look="second"
                  small
                  disabled={!labelOf(b.state)}
                  onClick={() => again(b.number)}
                  aria-label={`Print again, ${b.name}`}
                >
                  Print again
                </Button>
                <Button
                  look="quiet"
                  small
                  disabled={busy || (b.state.is === "is_made" && !isSilent)}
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
              src={labelOf(b.state) ?? ""}
              alt=""
              onLoad={() => setLoaded((l) => (l.includes(b.number) ? l : [...l, b.number]))}
              onError={() => setLoaded((l) => (l.includes(b.number) ? l : [...l, b.number]))}
            />
          ))}
      </div>
    </>
  );
}
