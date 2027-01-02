import type { BatchAtWork, RoastPlan } from "@eightblocks/contracts";
import { UNDO_MINUTES } from "@eightblocks/core/live";
import { Box, share } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { nextWeight } from "../counter/dark";
import { useStaysOn } from "../counter/stays-on";
import { useLeave } from "../kit/beside";
import { Pane, useSmaller } from "../kit/pane";
import { Keys, Num, Tick, useShade } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useTap } from "../taps/use-tap";
import { useRoast, useUnit } from "./day";
import {
  type BatchesNow,
  batchesNow,
  gramsOf,
  inRoasterNow,
  lbOf,
  lossSays,
  type NextBatch,
  nextBatch,
  oddWeight,
  shortOf,
  toWeigh,
  UNITS,
  type Unit,
  weighed,
} from "./plan";

const two = (lb: number): number => Math.round(lb * 100) / 100;
/** "Batch 3 of 4" */
export const batchWord = (now: BatchesNow, number: number): string =>
  now.of > 1 ? `Batch ${number} of ${now.of}` : "One batch";
const colorOf = (now: BatchesNow) => fieldOf(now.coffee.look.color);

/** One batch, by its address: first its green coffee, then what came out (4.4, 4.17). */
export function WeighPage({
  on = "next",
  coffee: id = "",
  batch = "1",
}: {
  readonly on?: string;
  readonly coffee?: string;
  readonly batch?: string;
}) {
  const { of, plan } = useRoast(on);
  const found = plan?.coffees.find((c) => c.id === id);
  const leave = useLeave(paths.roast);
  if (!plan || !found)
    return (
      <Pane title="One batch" home={paths.roast}>
        <Loaded of={of} needs="The scale">
          {() => <T tone="soft">This coffee is not in the roast anymore.</T>}
        </Loaded>
      </Pane>
    );
  const now = batchesNow(found);
  const number = Math.max(1, Number(batch) || 1);
  return <OneBatch key={`${id} ${number}`} plan={plan} now={now} number={number} onDone={leave} />;
}

function OneBatch({
  plan,
  now,
  number,
  onDone,
}: {
  readonly plan: RoastPlan;
  readonly now: BatchesNow;
  readonly number: number;
  readonly onDone: () => void;
}) {
  const [again, setAgain] = useState(false);
  const batch = now.coffee.done.find((b) => b.number === number);
  if (batch && (batch.state === "in_work" || again))
    return <CameOut plan={plan} now={now} batch={batch} onDone={onDone} />;
  if (batch) return <Weighed plan={plan} now={now} batch={batch} onAgain={() => setAgain(true)} />;
  return <GreenIn plan={plan} now={now} number={number} then={null} onDone={onDone} />;
}

/** What a tablet beside the roaster shows by itself: the next batch, as large as there is room (4.1). */
export function NextUp({ plan }: { readonly plan: RoastPlan }) {
  const [unit] = useUnit();
  const next: NextBatch | null = nextBatch(plan, unit);
  const [last] = inRoasterNow(plan);
  if (next)
    return (
      <GreenIn
        key={`${next.now.coffee.id} ${next.number}`}
        plan={plan}
        now={next.now}
        number={next.number}
        then={next.then}
        isFirst
      />
    );
  // The last one is in the roaster: only what comes out is missing.
  if (last)
    return (
      <CameOut
        key={`${last.now.coffee.id} ${last.batch.number}`}
        plan={plan}
        now={last.now}
        batch={last.batch}
        onDone={() => undefined}
      />
    );
  return <AllDone plan={plan} />;
}

function AllDone({ plan }: { readonly plan: RoastPlan }) {
  const isPlanned = plan.coffees.length > 0;
  return (
    <Pane
      gap={14}
      tall
      footer={
        isPlanned ? (
          <Button large to={paths.allRoasted(plan.on)}>
            Everything is roasted
          </Button>
        ) : undefined
      }
    >
      <View style={{ flexGrow: 1 }} />
      <T k="first" style={{ fontSize: 56, lineHeight: 60 }}>
        {isPlanned ? "Every batch is weighed." : "Nobody has ordered for this roast."}
      </T>
      <T k="h3" w={400} tone="soft" style={{ maxWidth: 480 }}>
        {isPlanned
          ? `Say that it is roasted, and everybody hears it ${w.minutesLong(UNDO_MINUTES)} later. Then come the stickers and the bags.`
          : "You can still roast for your own bags. Choose a coffee at the left."}
      </T>
      <View style={{ flexGrow: 2 }} />
    </Pane>
  );
}

/** "Weigh green": the number on the scale, and one tap when it is right. A blend names each part (4.17). */
function GreenIn({
  plan,
  now,
  number,
  then,
  isFirst = false,
  onDone,
}: {
  readonly plan: RoastPlan;
  readonly now: BatchesNow;
  readonly number: number;
  readonly then: string | null;
  /** It stands there by itself, and the next one takes its place. */
  readonly isFirst?: boolean;
  readonly onDone?: () => void;
}) {
  const { can } = useShop();
  const { width } = useLook();
  const scale = useScale();
  const shape = useShape();
  const smaller = useSmaller();
  const [unit] = useUnit();
  const { busy, wrong, run } = useTap();
  useStaysOn(nextWeight(plan, unit));
  const c = now.coffee;
  const isPhone = shape === "phone";
  const isBlend = c.madeOf.length > 1;
  const grams = now.each;
  const out = grams * (1 - c.lossBps / 10_000);
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const put = async (greenLb: number | null) => {
    if (!(await run({ what: "batch_in", roast: plan.id, product: c.id, number, greenLb }))) return;
    feel.done();
    onDone?.();
  };
  const [inside] = inRoasterNow(plan);
  const text = toWeigh(grams, unit);
  // The number is as wide as the page, whatever its unit.
  const room = isPhone ? width - 90 : shape === "wide" ? width - 520 : width * 0.66;
  const size = Math.min(isPhone ? 190 : 330 * scale, room / (text.length * 0.56));
  // Whoever has no scale at hand taps this one all day. On a tablet there is room for it beside the other.
  const checkOff = (
    <Button kind="pale" {...(isPhone ? smaller : { large: true })} busy={busy} onPress={() => void put(null)}>
      Just check it off
    </Button>
  );
  const change =
    isBlend && can.manager ? (
      <Button
        kind="pale"
        {...(isPhone ? smaller : { large: true })}
        to={paths.web(`/review/start/beans/${c.id}`)}
      >
        Change the blend
      </Button>
    ) : null;
  return (
    <Pane
      field={colorOf(now)}
      home={paths.roast}
      gap={10}
      tall
      wide
      footer={
        <>
          <Button kind="dark" large busy={busy} onPress={() => void put(two(lbOf(grams)))}>
            {isBlend ? (c.madeOf.length === 2 ? "Both weighed" : "All weighed") : "It is weighed"}
          </Button>
          {isPhone ? null : checkOff}
          {isPhone ? null : change}
        </>
      }
      under={
        isPhone ? (
          <Box row gap={8}>
            {checkOff}
            {change}
          </Box>
        ) : null
      }
    >
      <Box {...(isBlend ? { gap: 4 } : { row: true, at: "end", spread: "between", gap: 12 })}>
        <T
          k="h1"
          w={600}
          style={{
            letterSpacing: -0.5,
            fontSize: isPhone ? 26 : 29,
            lineHeight: isPhone ? 32 : 36,
            flexShrink: 1,
          }}
        >
          {c.name}
        </T>
        <T k="body" w={500} tone="soft">
          {`${batchWord(now, number)}${isBlend ? `, ${text} ${unit} green` : ""}`}
        </T>
      </Box>
      <Wrong>{wrong}</Wrong>
      {isBlend ? (
        <Box gap={12} pt={12}>
          {c.madeOf.map((part) => {
            const on = ticked.includes(part.name);
            return (
              <PartOfBlend
                key={part.name}
                name={part.name}
                share={w.percentShort(part.shareBps)}
                amount={toWeigh((grams * part.shareBps) / 10_000, unit)}
                unit={unit}
                on={on}
                onPress={() => {
                  feel.tick();
                  setTicked(on ? ticked.filter((x) => x !== part.name) : [...ticked, part.name]);
                }}
              />
            );
          })}
          <T tone="soft">{`Mixed before the roast. About ${toWeigh(out, unit)} ${unit} will come out.`}</T>
        </Box>
      ) : (
        <>
          <View style={{ flexGrow: 1, minHeight: 6 }} />
          <T k="h3" w={500} tone="soft">
            Weigh green
          </T>
          <Box row at="end" gap={10}>
            <Num size={size}>{text}</Num>
            <T
              w={500}
              // It is as large as its number wants it already.
              maxFontSizeMultiplier={1.1}
              style={{ fontSize: size * 0.15 + 12, lineHeight: size * 0.2 + 12, paddingBottom: size * 0.1 }}
            >
              {unit}
            </T>
          </Box>
          <T k="body" tone="soft">
            {then ?? `About ${toWeigh(out, unit)} ${unit} will come out.`}
          </T>
          <View style={{ flexGrow: 1.4, minHeight: 6 }} />
        </>
      )}
      {isFirst && inside ? <InRoaster plan={plan} now={inside.now} batch={inside.batch} unit={unit} /> : null}
    </Pane>
  );
}

function PartOfBlend({
  name,
  share,
  amount,
  unit,
  on,
  onPress,
}: {
  readonly name: string;
  readonly share: string;
  readonly amount: string;
  readonly unit: Unit;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  const [ground] = useShade("gray");
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const size = isPhone ? 84 : 128 * scale;
  // In very large letters the name needs the whole width.
  const isStacked = useLook().large && isPhone;
  return (
    <Press
      role="checkbox"
      on={on}
      feel="card"
      round={28}
      onPress={onPress}
      style={{
        backgroundColor: ground,
        paddingHorizontal: isPhone ? 18 : 28,
        paddingVertical: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
      }}
    >
      <Box flex row={!isStacked} gap={isStacked ? 0 : 14}>
        <Box flex={!isStacked}>
          <T w={600} style={{ fontSize: isPhone ? 19 : 28, lineHeight: isPhone ? 24 : 34 }}>
            {name}
          </T>
          <T tone="soft">{share}</T>
        </Box>
        <Box row gap={14}>
          <Num size={size}>{amount}</Num>
          <T w={500} style={{ fontSize: 22, lineHeight: 28 }}>
            {unit}
          </T>
        </Box>
      </Box>
      <Tick on={on} size={isPhone ? 38 : 56} />
    </Press>
  );
}

/** While the next one is weighed, the last one is still in the roaster. */
function InRoaster({
  plan,
  now,
  batch,
  unit,
}: {
  readonly plan: RoastPlan;
  readonly now: BatchesNow;
  readonly batch: BatchAtWork;
  readonly unit: Unit;
}) {
  const [ground] = useShade("gray");
  const c = now.coffee;
  const out = (batch.greenGrams ?? now.each) * (1 - c.lossBps / 10_000);
  return (
    <Box row wrap gap={14} px={20} py={12} round={28} bg={ground}>
      <Icon name="flame" size={26} stroke={2} />
      <Box flex style={{ minWidth: 200 }}>
        <T w={600} style={{ fontSize: 19, lineHeight: 24 }}>
          {`${now.of > 1 ? `Batch ${batch.number}` : w.shortCoffee(c.name)} is in the roaster`}
        </T>
        <T k="small" tone="soft">{`About ${toWeigh(out, unit)} ${unit} will come out`}</T>
      </Box>
      <Button kind="white" narrow to={paths.weigh(plan.on, c.id, batch.number)}>
        What came out?
      </Button>
    </Box>
  );
}

// ---- What came out ----

const DIGITS: Readonly<Record<Unit, number>> = { lb: 2, kg: 3, g: 0 };
/** One more key, as long as a scale could show it. */
export function typed(text: string, key: string, unit: Unit): string {
  if (key === "back") return text.slice(0, -1);
  if (key === ".") return text.includes(".") || DIGITS[unit] === 0 ? text : `${text || "0"}.`;
  const next = text === "0" ? key : `${text}${key}`;
  const [whole = "", part = ""] = next.split(".");
  return whole.length > (unit === "g" ? 6 : 4) || part.length > DIGITS[unit] ? text : next;
}
const inLb = (text: string, unit: Unit): number | null => {
  const lb = w.poundsOf(text, unit);
  return lb && lb > 0 ? lb : null;
};

/** Green in, roasted out, and at once whether that is usual (4.4). */
function CameOut({
  plan,
  now,
  batch,
  onDone,
}: {
  readonly plan: RoastPlan;
  readonly now: BatchesNow;
  readonly batch: BatchAtWork;
  readonly onDone: () => void;
}) {
  const c = now.coffee;
  const go = useGo();
  const shape = useShape();
  const [unit, setUnit] = useUnit();
  const first = (u: Unit) => weighed(batch.greenGrams ?? now.each, u);
  const scale = `weigh/${plan.on}/${c.id}/${batch.number}`;
  const [green, setGreen, sentGreen] = useTyped(`${scale}/green`, first(unit));
  const before = batch.roastedGrams === null ? "" : weighed(batch.roastedGrams, unit);
  const [out, setOut, sentOut] = useTyped(`${scale}/out`, before);
  const [field, setField] = useState<"green" | "out">("out");
  /** The first key takes the place of what stood there. */
  const [isFresh, setIsFresh] = useState(out === before);
  const { busy, wrong, run } = useTap();
  /** The question that somebody has just read. With the second press they say yes to it. */
  const [asked, setAsked] = useState<string | null>(null);
  useStaysOn(nextWeight(plan, unit));
  const [greenLb, outLb] = [inLb(green, unit), inLb(out, unit)];
  const loss = greenLb && outLb ? lossSays(greenLb, outLb, c.range) : null;
  const odd =
    greenLb && outLb && loss?.is !== "wrong"
      ? oddWeight({
          greenLb,
          roastedLb: outLb,
          planGrams: c.batches?.eachGrams ?? null,
          usual: c.range,
          unit,
        })
      : null;
  const isAsking = odd !== null && asked === odd;
  const onKey = (key: string) => {
    feel.tick();
    const [now_, set] = field === "green" ? [green, setGreen] : [out, setOut];
    set(typed(isFresh && key !== "back" ? "" : now_, key, unit));
    setIsFresh(false);
  };
  const choose = (which: "green" | "out") => {
    setField(which);
    setIsFresh(true);
  };
  const change = (next: Unit) => {
    const turn = (text: string) => {
      const lb = inLb(text, unit);
      return lb ? weighed(gramsOf(lb), next) : "";
    };
    setGreen(turn(green));
    setOut(turn(out));
    setUnit(next);
    setIsFresh(true);
  };
  const save = async () => {
    if (!greenLb || !outLb || !loss || loss.is === "wrong") return;
    if (odd && !isAsking) return setAsked(odd);
    if (loss.is === "more" && loss.bps !== null)
      return go(paths.lost({ on: plan.on, coffee: c.id, batch: batch.number, green: greenLb, out: outLb }));
    const done = await run({
      what: "weigh",
      roast: plan.id,
      product: c.id,
      number: batch.number,
      greenLb,
      roastedLb: outLb,
      because: null,
      note: null,
    });
    if (!done) return;
    sentGreen();
    sentOut();
    feel.done();
    const after = {
      ...c,
      done: [
        ...c.done.filter((b) => b.number !== batch.number),
        { ...batch, state: "weighed" as const, greenGrams: gramsOf(greenLb), roastedGrams: gramsOf(outLb) },
      ],
    };
    onDone();
    if (shortOf(after)) go(paths.short(plan.on, c.id));
  };
  const isWide = shape !== "phone";
  const boxes = (
    <Box row={!isWide} gap={12}>
      <Weight
        name="Green in"
        text={green}
        unit={unit}
        on={field === "green"}
        onPress={() => choose("green")}
      />
      <Weight name="Roasted out" text={out} unit={unit} on={field === "out"} onPress={() => choose("out")} />
    </Box>
  );
  const comesOut = `${toWeigh((greenLb ? gramsOf(greenLb) : now.each) * (1 - c.lossBps / 10_000), unit)} ${unit}`;
  // Nothing is usual before six batches are weighed (rule 51).
  const says = loss ? (
    <Box row at="start" gap={10} role="status">
      <Icon
        name={
          isAsking || !["usual", "unknown"].includes(loss.is)
            ? "warning"
            : loss.is === "usual"
              ? "check"
              : "info"
        }
        size={24}
        stroke={2.4}
      />
      <T k="body" w={600} style={{ flexShrink: 1 }}>
        {isAsking ? odd : loss.says}
      </T>
    </Box>
  ) : (
    <T tone="soft">{c.range ? `Usually about ${comesOut} comes out.` : `About ${comesOut} will come out.`}</T>
  );
  const button = (
    <Button kind="dark" large busy={busy} off={!loss || loss.is === "wrong"} onPress={() => void save()}>
      {isAsking ? "Yes, save it" : now.of > 1 ? `Save batch ${batch.number}` : "Save it"}
    </Button>
  );
  const units = (
    <View style={{ width: 210 }}>
      <Segments<Unit>
        label="What your scale shows"
        value={unit}
        onChange={change}
        options={UNITS.map((key) => ({ key, name: key }))}
      />
    </View>
  );
  return (
    <Pane
      field={colorOf(now)}
      home={paths.roast}
      leave="close"
      gap={16}
      tall
      wide
      footer={isWide ? undefined : button}
    >
      <Box row at="end" spread="between" gap={12}>
        <T
          k="h1"
          w={600}
          style={{
            letterSpacing: -0.5,
            fontSize: isWide ? 29 : 24,
            lineHeight: isWide ? 36 : 30,
            flexShrink: 1,
          }}
        >
          {c.name}
        </T>
        <T k="body" w={500} tone="soft">
          {batchWord(now, batch.number)}
        </T>
      </Box>
      <Wrong>{wrong}</Wrong>
      {isWide ? (
        <Box row at="stretch" gap={24} style={{ flexGrow: 1 }}>
          <Box gap={16} style={{ flex: 0.86 }}>
            {boxes}
            {says}
            <View style={{ flexGrow: 1 }} />
            {units}
          </Box>
          <Box gap={12} style={{ flex: 1.1 }}>
            <KeysHere onKey={onKey} onReturn={() => void save()} whole={unit === "g"} />
            {button}
          </Box>
        </Box>
      ) : (
        <>
          {boxes}
          {says}
          <View style={{ flexGrow: 1 }} />
          {units}
          <Keys onKey={onKey} onReturn={() => void save()} whole={unit === "g"} h={58} />
        </>
      )}
    </Pane>
  );
}
/** As high as there is room above the button. */
function KeysHere({
  onKey,
  onReturn,
  whole,
}: {
  readonly onKey: (key: string) => void;
  readonly onReturn: () => void;
  readonly whole: boolean;
}) {
  const { height } = useLook();
  const shape = useShape();
  const h = shape === "wide" ? (height - 330) / 4 - 8 : 84;
  return <Keys onKey={onKey} onReturn={onReturn} whole={whole} h={Math.max(56, Math.min(112, h))} gap={10} />;
}

function Weight({
  name,
  text,
  unit,
  on,
  onPress,
}: {
  readonly name: string;
  readonly text: string;
  readonly unit: Unit;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  const [ground, ink] = useShade("gray");
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const size = isPhone ? 40 : 92 * scale;
  return (
    <Press
      role="radio"
      on={on}
      feel="card"
      round={byOs(24, 20)}
      onPress={onPress}
      style={{
        ...(isPhone ? share() : {}),
        paddingHorizontal: isPhone ? 14 : 22,
        paddingVertical: 12,
        backgroundColor: on ? "#FFFFFF" : ground,
        ...(on ? { boxShadow: `0px 0px 0px 3px ${ink}` } : {}),
      }}
    >
      <T k="small" w={600} color={on ? "#3B3F45" : ink}>
        {name}
      </T>
      <Box row at="end" gap={6}>
        <Num size={size} color={on ? "#15171A" : ink}>
          {text || "0"}
        </Num>
        <T
          w={500}
          color={on ? "#15171A" : ink}
          style={{ fontSize: 19, lineHeight: 24, paddingBottom: size * 0.12 }}
        >
          {unit}
        </T>
      </Box>
    </Press>
  );
}

/** A batch that is weighed or ticked off already. */
function Weighed({
  plan,
  now,
  batch: b,
  onAgain,
}: {
  readonly plan: RoastPlan;
  readonly now: BatchesNow;
  readonly batch: BatchAtWork;
  readonly onAgain: () => void;
}) {
  const { work } = useShop();
  const [unit] = useUnit();
  const { busy, wrong, run } = useTap();
  const smaller = useSmaller();
  const isWeighed = b.state === "weighed" && b.greenGrams !== null && b.roastedGrams !== null;
  const loss = isWeighed
    ? lossSays(lbOf(b.greenGrams ?? 0), lbOf(b.roastedGrams ?? 0), now.coffee.range)
    : null;
  return (
    <Pane
      field={colorOf(now)}
      home={paths.roast}
      gap={12}
      tall
      footer={
        <Button kind="dark" large onPress={onAgain}>
          {isWeighed ? "Weigh it again" : "What came out?"}
        </Button>
      }
      under={
        <Box row>
          <Button
            kind="pale"
            {...smaller}
            busy={busy}
            onPress={() =>
              void run({ what: "batch_out", roast: plan.id, product: now.coffee.id, number: b.number })
            }
          >
            It is not roasted yet
          </Button>
        </Box>
      }
    >
      <Box row at="end" spread="between" gap={12}>
        <T k="h1" w={600} style={{ letterSpacing: -0.5, fontSize: 28, lineHeight: 34, flexShrink: 1 }}>
          {now.coffee.name}
        </T>
        <T k="body" w={500} tone="soft">
          {batchWord(now, b.number)}
        </T>
      </Box>
      <Wrong>{wrong}</Wrong>
      <Box row gap={14} pt={18}>
        <Tick on size={52} />
        <T k="h2">{isWeighed ? "It is weighed." : "It is checked off."}</T>
      </Box>
      {isWeighed ? (
        <Fact>{`${weighed(b.greenGrams ?? 0, unit)} ${unit} in, ${weighed(b.roastedGrams ?? 0, unit)} ${unit} out.`}</Fact>
      ) : null}
      {loss ? <Fact>{loss.says}</Fact> : null}
      <T tone="soft">
        {`${w.time(b.at, work.timeZone)}${b.by ? `, ${w.byWhom(b.by)}` : ""}${b.corrected ? ". Weighed again" : ""}`}
      </T>
    </Pane>
  );
}
const Fact = ({ children }: { readonly children: ReactNode }) => (
  <T w={600} style={{ fontSize: 22, lineHeight: 29 }}>
    {children}
  </T>
);
