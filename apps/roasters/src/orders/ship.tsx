import {
  askToCollect,
  type BoxToShip,
  cancelLabel,
  listBoxes,
  notePrinted,
  printLabels,
} from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { transparent } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { isIphone } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSpot } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Hint, Step, Tick, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { TypedNum } from "../kit/typed-num";
import { paths } from "../paths";
import { printLabelsOf } from "../print/labels";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useWork } from "../today/work";
import { useBoxes } from "./lists";
import { bagsOf } from "./theirs";

const why = (error: ApiError): string | null =>
  error.code === "helper_silent"
    ? "USPS does not answer right now. Please try again in a minute."
    : error.details.field === "size"
      ? "USPS does not take a box of this size. Please measure it once more."
      : error.details.why === "batch_stopped"
        ? "One of these is from a batch that was stopped. Please keep it here."
        : null;

/** Of a test order. */
const NO_POST = "It has “Test” on it and costs nothing, and no carrier takes it.";

/** All boxes at once: what it costs stands on the button (3.10). */
export function PrintAll({ floats = false }: { readonly floats?: boolean }) {
  const { c } = useLook();
  const { shop } = useShop();
  const insets = useSafeAreaInsets();
  const { waits } = useBoxes();
  const go = useGo();
  const { busy, wrong, run } = usePress();
  const boxes = waits.filter((b) => b.status === "none");
  if (boxes.length === 0) return null;
  const cards = boxes.filter((b) => b.isGift).length;
  const isTest = boxes.every((b) => b.isTest);
  const cents = boxes.reduce((n, b) => n + b.cents, 0);
  const print = () =>
    run(async () => {
      await ask(printLabels, {
        params: { shop },
        body: { boxes: boxes.map((b) => ({ number: b.number })) },
      });
      await renew(listBoxes);
      go(paths.labels(boxes.map((b) => b.number)));
    }, why);
  const inside = (
    <>
      <Wrong>{wrong}</Wrong>
      <Button icon="printer" large busy={busy} onPress={print}>
        {`Print ${w.count(boxes.length, "label")}${cards > 0 ? ` and ${w.count(cards, "card")}` : ""}, ${w.usd(cents)}`}
      </Button>
      <T k="note" tone="soft" center>
        {isTest
          ? NO_POST
          : boxes.every((b) => b.paidBy === "customer")
            ? "The customers paid the postage. A label can be cancelled until the box is scanned."
            : "A label can be cancelled until the box is scanned."}
      </T>
    </>
  );
  if (!floats) return inside;
  return (
    <Box
      px={16}
      pt={18}
      gap={8}
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: insets.bottom + (isIphone ? 66 : 80),
        backgroundImage: `linear-gradient(to bottom, ${transparent(c.page)} 0px, ${c.page} 18px)`,
      }}
    >
      {inside}
    </Box>
  );
}

const TENTH = 45.359_237;
const LEAST = 1;
/** 66 lb. A box of coffee never is, and the mail takes little more. */
const MOST = 660;
const between = (tenths: number): number => Math.min(MOST, Math.max(LEAST, tenths));
/** One box, before its label is bought: what is in it, what it weighs, and how large it is (3.11, 3.24). */
export function BoxPage({ number = "" }: { readonly number?: string }) {
  const { shop, work } = useShop();
  const { boxes } = useBoxes();
  const { day } = useWork();
  const go = useGo();
  const spot = useSpot();
  const { busy, wrong, run } = usePress();
  const [tenths, setTenths] = useState<number | null>(null);
  const [sides, setSides] = useState<readonly [string, string, string] | null>(null);
  const line = [
    ...(day.data?.toShip ?? []),
    ...(day.data?.cameBack ?? []),
    ...(day.data?.keepBack ?? []),
  ].find((l) => l.number === number);
  return (
    <Loaded
      of={boxes}
      gone={
        <Pane title="This box is gone." home={paths.ship}>
          <T tone="soft">It was sent, or somebody picks the order up after all.</T>
        </Pane>
      }
    >
      {({ boxes: all, sizes, mail, weighThem }) => {
        const b = all.find((x) => x.number === number);
        if (!b)
          return (
            <Pane title="This box is gone." home={paths.ship}>
              <T tone="soft">It was sent, or somebody picks the order up after all.</T>
            </Pane>
          );
        const now = tenths ?? Math.max(LEAST, Math.round(b.grams / TENTH));
        const size = sizes.find((s) => s.upToGrams >= b.grams) ?? sizes.at(-1);
        const print = () =>
          run(async () => {
            const typed = sides?.map((s) => Number(s.replace(",", ".")));
            await ask(printLabels, {
              params: { shop },
              body: {
                boxes: [{ number, ...(tenths === null ? {} : { grams: Math.round(now * TENTH) }) }],
                ...(typed && size
                  ? {
                      sizes: [
                        {
                          upToGrams: size.upToGrams,
                          length: typed[0] ?? 0,
                          width: typed[1] ?? 0,
                          height: typed[2] ?? 0,
                        },
                      ],
                    }
                  : {}),
              },
            });
            await renew(listBoxes);
            spot?.close();
            go(paths.labels([number]));
          }, why);
        const hasLabel = b.status !== "none";
        const isOff = w.mustStay(b.hint) && b.hint !== "part";
        const takeOff = () =>
          run(
            async () => {
              await ask(cancelLabel, { params: { shop, number } });
              await renewWork();
              say("The label is cancelled, and gives its price back.");
              // This box goes nowhere, so its page is over. What becomes of the bags stands on the page of the order.
              if (!isOff) return;
              spot?.close();
              go(paths.order(number));
            },
            (error) => (error.code === "too_late" ? "USPS has scanned this box already." : null),
          );
        const again = (
          <Button key="again" icon="printer" large to={paths.labels([number])}>
            {b.status === "buying" ? "Print it" : "Print it again"}
          </Button>
        );
        const cancel = (
          <Button key="cancel" kind={isOff ? "main" : "soft"} large busy={busy} onPress={takeOff}>
            Cancel the label
          </Button>
        );
        return (
          <Pane
            title={b.name}
            sub={`${b.town}. The street is on the label`}
            home={paths.ship}
            leave="close"
            long
            footer={
              hasLabel ? (
                // Nobody needs the label of a box that must not go out.
                isOff ? (
                  cancel
                ) : (
                  [again, cancel]
                )
              ) : (
                <Button icon="printer" large busy={busy} onPress={print}>
                  {b.isTest ? "Print the test label" : `Buy and print, ${w.usd(b.cents)}`}
                </Button>
              )
            }
          >
            {b.isTest ? (
              <Hint icon="info">{NO_POST}</Hint>
            ) : (
              <Hints box={b} name={w.firstName(b.name)} today={work.today} />
            )}
            <Rows inset={line ? 84 : 62}>
              {line ? (
                line.items.map((i) => (
                  <Row
                    key={i.item}
                    strong
                    title={`${i.quantity > 1 ? `${i.quantity} × ` : ""}${w.shortCoffee(i.name)}, ${i.size}, ${w.grind(i.grind)}`}
                    sub={
                      i.stopped
                        ? "Stays here. Its roast was stopped"
                        : `${isOff ? "It is in this box" : "Goes in this box"}${b.roastedOn ? `. Roasted ${w.when(b.roastedOn, work.today)}` : ""}`
                    }
                    subTone={i.stopped ? "danger" : "soft"}
                    picture={<Thumb look={i.look} />}
                  />
                ))
              ) : (
                <Row
                  strong
                  title={b.coffees}
                  sub={isOff ? "It is in this box" : "Goes in this box"}
                  picture={<Tile icon="bag" />}
                />
              )}
              {b.isGift ? (
                <Row
                  strong
                  title="It is a gift"
                  sub="Put the card in, and nothing with a price"
                  picture={<Tile icon="gift" />}
                  to={paths.cards(number)}
                />
              ) : null}
            </Rows>
            {hasLabel ? null : (
              <Card>
                <Box row gap={10}>
                  <Box flex>
                    <T k="small" tone="soft">
                      Weight
                    </T>
                    <Box row at="center" gap={6}>
                      <TypedNum
                        value={(now / 10).toFixed(1)}
                        label="Weight of the box in pounds"
                        size={48}
                        onChange={(pounds) => setTenths(between(Math.round(pounds * 10)))}
                      />
                      <T w={500}>lb</T>
                    </Box>
                  </Box>
                  <Step
                    sign="minus"
                    label="Less"
                    off={now <= LEAST}
                    onPress={() => setTenths(between(now - 1))}
                  />
                  <Step
                    sign="plus"
                    label="More"
                    off={now >= MOST}
                    onPress={() => setTenths(between(now + 1))}
                  />
                </Box>
                <T k="note" tone="soft">
                  {weighThem
                    ? "The last ones were heavier than we had said. Please weigh this one."
                    : `Worked out from ${w.count(bagsOf(line ? w.thatGo(line.items) : []) || 1, "bag")} and the box. USPS weighs it again.`}
                </T>
              </Card>
            )}
            <Rows inset={62}>
              {b.isTest ? null : (
                <Row
                  title="USPS Ground"
                  sub={
                    b.arrives
                      ? `Arrives ${w.days(b.arrives.from, b.arrives.until)}, if it leaves ${w.when(mail.on, work.today)}`
                      : `The next mail comes ${w.when(mail.on, work.today)}`
                  }
                  end={w.usd(b.cents)}
                  picture={<Tile icon="truck" />}
                />
              )}
              {size && !hasLabel ? (
                <Row
                  title={`Box of ${size.length} × ${size.width} × ${size.height} in`}
                  sub={
                    size.isOurs
                      ? "That is our guess. Measure it once, and it stays"
                      : "Same as last time. Tap it for another box"
                  }
                  picture={<Tile icon="box" />}
                  onPress={() => setSides([String(size.length), String(size.width), String(size.height)])}
                />
              ) : null}
            </Rows>
            {sides ? (
              <Fields title="The outside of the box, in inches">
                {(["Length", "Width", "Height"] as const).map((name, i) => (
                  <Field
                    key={name}
                    name={name}
                    value={sides[i] ?? ""}
                    onChange={(text) =>
                      setSides(
                        sides.map((s, at) => (at === i ? text : s)) as unknown as readonly [
                          string,
                          string,
                          string,
                        ],
                      )
                    }
                    inputMode="decimal"
                    maxLength={5}
                  />
                ))}
              </Fields>
            ) : null}
            <Wrong>{wrong}</Wrong>
          </Pane>
        );
      }}
    </Loaded>
  );
}

function Hints({
  box: b,
  name,
  today,
}: {
  readonly box: BoxToShip;
  readonly name: string;
  readonly today: string;
}) {
  if (w.mustStay(b.hint)) {
    const { title, text } = w.keepBoxBack({ why: b.hint, name, stays: b.stays });
    return <Hint icon="warning" shade="red">{`${title}. ${text}.`}</Hint>;
  }
  switch (b.hint) {
    case "late":
      return (
        <Hint icon="clock" shade="amber">
          {`${w.shouldHaveLeft(b.leavesOn, today)}.`}
        </Hint>
      );
    case "after_all":
      return (
        <Hint icon="truck" shade="amber">
          {`${name} wants it by mail after all, and the postage is paid. The bag is on the shelf.`}
        </Hint>
      );
    case "new_address":
      return (
        <Hint icon="truck" shade="amber">
          {`It came back, and ${name} has another address. Print a new label for it.`}
        </Hint>
      );
    case "not_scanned":
      return (
        <Hint icon="truck" shade="amber">
          Its label is two days old, and USPS has not scanned the box. Did it leave? If not, give it to your
          carrier today.
        </Hint>
      );
    default:
      return null;
  }
}

const [ROUND, SLOW] = [2, 20];
/** So many rounds a shop waits for USPS. After that the page says that they do not come right now. */
const PATIENT = 10;
/** The labels come from USPS a moment later, and go to the printer by themselves (3.12). */
export function LabelsPage({ numbers = "" }: { readonly numbers?: string }) {
  const { shop, work } = useShop();
  const shape = useShape();
  const mine = numbers.split(",").filter(Boolean);
  const rounds = useRef(0);
  const isMine = (b: BoxToShip) => mine.includes(b.number);
  const boxes = useAsk(
    listBoxes,
    { params: { shop } },
    {
      fresh: 0,
      every: (last) => {
        if (!last?.boxes.some((b) => isMine(b) && b.status === "buying")) return false;
        rounds.current += 1;
        return rounds.current > PATIENT ? SLOW : ROUND;
      },
    },
  );
  const some = (boxes.data?.boxes ?? []).filter(isMine);
  const waits = some.filter((b) => b.status === "buying");
  const ready = some.filter((b) => b.labelUrl !== null);
  const isSilent = waits.length > 0 && (rounds.current > PATIENT || boxes.data?.labelsWaitSince != null);
  const [isPrinted, setIsPrinted] = useState(false);
  const [closed, setClosed] = useState<readonly string[]>([]);
  const [cancels, setCancels] = useState(false);
  const { busy, wrong, run } = usePress();
  const print = (which: readonly BoxToShip[]) =>
    run(async () => {
      const urls = which.map((b) => b.labelUrl).filter((u) => u !== null);
      const done = await printLabelsOf(urls).catch(() => {
        throw new ApiError("no_answer", 0, {});
      });
      setIsPrinted(true);
      if (done) await ask(notePrinted, { params: { shop }, body: { what: "labels" } }).catch(() => undefined);
    });
  const isReady = waits.length === 0 && ready.length > 0;
  const isFirst = useRef(true);
  // Once, when the last label is there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when they have all come
  useEffect(() => {
    if (!isReady || !isFirst.current) return;
    isFirst.current = false;
    void print(ready);
  }, [isReady]);
  const collect = boxes.data?.collect ?? null;
  const call = () =>
    run(
      async () => {
        await ask(askToCollect, { params: { shop } });
        await renew(listBoxes);
      },
      (error) =>
        error.code === "helper_silent" ? "USPS does not answer right now. Please try again." : null,
    );
  const takeAway = (number: string) =>
    run(
      async () => {
        await ask(cancelLabel, { params: { shop, number } });
        await renewWork();
        setCancels(false);
        say("The label is cancelled, and gives its price back.");
      },
      (error) => (error.code === "too_late" ? "USPS has scanned this box already." : null),
    );
  const n = some.length;
  const isTest = n > 0 && some.every((b) => b.isTest);
  const mail = boxes.data?.mail;
  if (n === 0)
    return (
      <Pane title={boxes.data ? "No label is left." : "Your labels"} home={paths.ship} leave="close">
        <Loaded of={boxes} needs="A label">
          {() => (
            <T k="body" tone="soft">
              They are cancelled, or somebody else has done it. The boxes that wait stand in the list.
            </T>
          )}
        </Loaded>
        <Button large to={paths.ship}>
          To the boxes
        </Button>
      </Pane>
    );
  return (
    <Pane
      title={
        waits.length > 0
          ? isSilent
            ? "Labels do not work right now."
            : `Getting ${w.count(waits.length, "label")}${isTest ? "" : " from USPS"}.`
          : `${w.sentence(w.count(n, "label"))} ${n === 1 ? "is" : "are"} ${isPrinted ? "printed" : "ready"}.`
      }
      sub={
        isSilent
          ? "We keep trying, and tell you when they are there. You can pack the boxes meanwhile, and pickups go on."
          : isTest
            ? NO_POST
            : n === 1
              ? "The customer hears about it when USPS scans the box."
              : "Each customer hears about it when USPS scans their box."
      }
      home={paths.ship}
      leave="close"
      footer={
        <>
          <Button large to={paths.ship}>
            Done
          </Button>
          <Button
            kind="soft"
            large
            icon="printer"
            off={ready.length === 0}
            busy={busy}
            onPress={() => print(ready)}
          >
            Print again
          </Button>
          {shape !== "phone" ? (
            <Button kind="soft" large onPress={() => setCancels(!cancels)}>
              {cancels ? "Keep them all" : "Cancel one"}
            </Button>
          ) : null}
        </>
      }
    >
      <Wrong>{wrong}</Wrong>
      <Rows title="Before you close the boxes" inset={62}>
        {some.map((b) => {
          const on = closed.includes(b.number);
          return cancels ? (
            <Row
              key={b.number}
              title={b.name}
              sub={b.coffees}
              hasWords
              control={
                <Button small narrow kind="danger" busy={busy} onPress={() => takeAway(b.number)}>
                  Cancel it
                </Button>
              }
            />
          ) : (
            <Row
              key={b.number}
              strong
              title={`${b.name}: ${b.coffees}`}
              sub={
                b.isGift
                  ? "And the card"
                  : b.status === "buying"
                    ? b.isTest
                      ? "Its label is on the way"
                      : "USPS is making its label"
                    : `To ${b.town}`
              }
              picture={<Tick on={on} size={34} />}
              ticked={on}
              onPress={() => setClosed(on ? closed.filter((x) => x !== b.number) : [...closed, b.number])}
            />
          );
        })}
      </Rows>
      <Rows inset={62}>
        {isTest ? null : (
          <Row
            title={
              collect
                ? `USPS collects them ${w.when(collect.on, work.today)}`
                : "Give them to your mail carrier"
            }
            sub={
              collect
                ? "Put them where your carrier finds them"
                : mail
                  ? `${w.sentence(w.when(mail.on, work.today))}${mail.at === null ? "" : ` at about ${w.clock(mail.at)}`}`
                  : undefined
            }
            picture={<Tile icon="truck" />}
          />
        )}
        {collect || isTest || ready.length === 0 ? null : (
          <Row
            title="Or let USPS collect them"
            sub="Free, with your next mail"
            picture={<Tile icon="calendar" />}
            busy={busy}
            onPress={() => void call()}
          />
        )}
        {shape === "phone" ? (
          <Row
            title={cancels ? "Keep them all" : "Cancel one"}
            sub={isTest ? undefined : "Until USPS has scanned the box"}
            picture={<Tile icon="close" />}
            onPress={() => setCancels(!cancels)}
          />
        ) : null}
      </Rows>
      <View />
    </Pane>
  );
}
