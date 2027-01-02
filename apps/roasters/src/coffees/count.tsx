import { type AnswerOf, getGreenCount, getGreenHere } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { View } from "react-native";
import { useStaysOn } from "../counter/stays-on";
import { SpotIs, useLeave } from "../kit/beside";
import { ListColumn, Split } from "../kit/in-tab";
import { Pane } from "../kit/pane";
import { Hint, Keys, Num, Swatch, Tick } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { lotsAfter } from "../taps/after";
import { useTaps } from "../taps/queue";
import { useTap } from "../taps/use-tap";
import { useCoffees } from "./coffees";
import { typeKey } from "./keys";

type Lot = AnswerOf<typeof getGreenCount>["lots"][number];

/** Whoever sees no amounts has no page about the green coffee, and counts it all the same. */
const useGreenHome = () => (useShop().can.numbers ? paths.green : paths.coffees);

/** What is really on the shelf, one coffee after the other (5.11). */
export function CountPage() {
  const { shop, work } = useShop();
  const taps = useTaps();
  const home = useGreenHome();
  const of = useAsk(getGreenCount, { params: { shop } }, { keep: true, fresh: 60 });
  if (!of.data || of.data.lots.length === 0)
    return (
      <Pane title="Count the shelf" leave="close" home={home}>
        <Loaded of={of} needs="The list of green coffees">
          {() => <T k="body">There is no green coffee to count yet.</T>}
        </Loaded>
      </Pane>
    );
  return <Counting lots={lotsAfter(of.data.lots, taps, work.today)} />;
}

/** What somebody has counted so far. Whoever is called to the counter goes on with it later on the same day. */
export interface CountDraft {
  readonly on: string;
  readonly typed: Readonly<Record<string, string>>;
}
const NOBODY_WONDERS = 0.05;

function Counting({ lots }: { readonly lots: readonly Lot[] }) {
  const { shop, work } = useShop();
  const shape = useShape();
  const isPhone = shape === "phone";
  const scale = useScale();
  const { c: colors, height } = useLook();
  const home = useGreenHome();
  const leave = useLeave(home);
  const { busy, wrong, run } = useTap();
  const { data: coffees } = useCoffees();
  const { data: here } = useAsk(getGreenHere, { params: { shop } }, { keep: true });
  const [draft, setDraft] = useKept<CountDraft | null>("green_count", null);
  const typed = draft?.on === work.today ? draft.typed : {};
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      lots.findIndex((l) => !typed[l.id]),
    ),
  );
  const lot = lots[at] ?? lots[0];
  const color = coffees?.coffees.find((x) => x.name === lot?.name)?.look.color ?? null;
  const text = lot ? (typed[lot.id] ?? "") : "";
  useStaysOn(
    lot
      ? {
          color,
          name: "Count the shelf",
          big: w.shortCoffee(lot.name),
          says: [{ title: `${at + 1} of ${lots.length}`, sub: "coffees" }],
        }
      : null,
  );
  if (!lot) return null;
  const put = (next: string) => setDraft({ on: work.today, typed: { ...typed, [lot.id]: next } });
  const bag = here?.lots.find((l) => l.id === lot.id)?.bagLb ?? null;
  const after = lots.slice(at + 1).find((l) => !typed[l.id]) ?? lots[at + 1] ?? null;
  const counts = lots
    .filter((l) => typed[l.id])
    .map((l) => ({ lot: l.id, pounds: Number(typed[l.id]) || 0 }));
  const save = async () => {
    if (!(await run({ what: "count_green", counts }))) return;
    setDraft(null);
    say("Thank you. Every plan is right again.");
    leave();
  };
  const next = () => {
    feel.tick();
    if (after) setAt(lots.indexOf(after));
  };
  const gap = lot.booksLb !== null && text ? Number(text) - lot.booksLb : null;
  const isFar =
    gap !== null && lot.booksLb !== null && Math.abs(gap) > Math.max(5, lot.booksLb * NOBODY_WONDERS * 2);
  const field = shape === "phone" ? undefined : fieldOf(color);
  const size = isPhone ? 76 : shape === "wide" ? 168 * scale : 112;
  const main = after ? (
    <Button large kind={field ? "dark" : "main"} onPress={next}>
      {text ? `Next: ${w.shortCoffee(after.name)}` : `Skip to ${w.shortCoffee(after.name)}`}
    </Button>
  ) : (
    <Button
      large
      kind={field ? "dark" : "main"}
      busy={busy}
      off={counts.length === 0}
      onPress={() => void save()}
    >
      Save the count
    </Button>
  );
  const keys = (
    <Box gap={14}>
      <Keys
        h={isPhone ? Math.min(58, Math.max(44, height * 0.066)) : shape === "wide" ? 82 * scale : 76}
        onReturn={() => (after ? next() : counts.length > 0 ? void save() : undefined)}
        onKey={(key) => put(typeKey(text, key))}
      />
      {isPhone ? null : main}
    </Box>
  );
  const names = (
    <Box gap={8}>
      {lots.map((l, i) => {
        const mine = coffees?.coffees.find((x) => x.name === l.name);
        const says = typed[l.id];
        return (
          <Press
            key={l.id}
            on={i === at}
            onPress={() => setAt(i)}
            round={byOs(20, 18)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 64,
              paddingHorizontal: 14,
              borderRadius: byOs(20, 18),
              backgroundColor: colors.card,
              borderWidth: 2.5,
              borderColor: i === at ? colors.ink : colors.card,
            }}
          >
            <Swatch color={mine?.look.color ?? "straw"} />
            <Box flex gap={1}>
              <T k="row" w={600}>
                {w.shortCoffee(l.name)}
              </T>
              <T k="rowSub" tone="soft">
                {says
                  ? `${says} lb`
                  : l.countedOn
                    ? `Last counted on ${w.dateName(l.countedOn)}`
                    : "Not counted yet"}
              </T>
            </Box>
            {says ? <Tick on size={28} /> : null}
          </Press>
        );
      })}
    </Box>
  );
  const number = (
    <Box
      {...(isPhone ? { row: true, wrap: true, spread: "between" } : { at: "start" })}
      gap={isPhone ? 10 : 6}
    >
      <Box row at="end" gap={8} accessible accessibilityLabel={`${text || "0"} pounds`}>
        <Num size={size}>{text || "0"}</Num>
        <T w={500} style={{ fontSize: size * 0.26, lineHeight: size * 0.34, paddingBottom: size * 0.1 }}>
          lb
        </T>
      </Box>
      {bag ? (
        <Button
          kind={field ? "pale" : "soft"}
          icon="plus"
          small={isPhone}
          narrow
          {...(isPhone ? { label: `A full bag, ${bag} pounds` } : {})}
          onPress={() => {
            feel.tick();
            put(String(Math.round((Number(text || 0) + bag) * 10) / 10));
          }}
        >
          {isPhone ? "A full bag" : `A full bag, ${bag} lb`}
        </Button>
      ) : null}
    </Box>
  );
  const words = (
    <Box row gap={12}>
      {isPhone && color ? <Swatch color={color} h={36} w={10} /> : null}
      <Box flex gap={2}>
        <T k={isPhone ? "h2" : "h1"}>{w.shortCoffee(lot.name)}</T>
        <T tone="soft">
          {lot.booksLb === null
            ? "Count the full bags, and weigh the open one."
            : `The books say ${Math.round(lot.booksLb)} lb.`}
        </T>
      </Box>
    </Box>
  );
  const hint =
    gap === null ? null : (
      <Hint icon={isFar ? "warning" : "check"} shade={isFar ? "amber" : "green"}>
        {Math.abs(gap) < 0.5
          ? "As the books say."
          : `${w.sentence(`${Math.abs(Math.round(gap * 10) / 10)} lb ${gap < 0 ? "less" : "more"} than the books.`)} ${
              isFar ? "Count it once more to be sure." : "That is usual after some weeks."
            }`}
      </Hint>
    );
  const some =
    after && counts.length > 0 ? (
      <Button kind={field ? "pale" : "plain"} narrow={!isPhone} busy={busy} onPress={() => void save()}>
        {`Save ${w.count(counts.length, "coffee")}`}
      </Button>
    ) : null;
  if (isPhone)
    return (
      <Pane
        title="Count the shelf"
        sub={`${at + 1} of ${lots.length}`}
        leave="close"
        home={home}
        gap={14}
        tall
        footer={
          <>
            <Wrong>{wrong}</Wrong>
            {main}
            {some}
          </>
        }
      >
        {words}
        {number}
        {hint}
        <View style={{ flexGrow: 1 }} />
        {keys}
      </Pane>
    );
  const shown = (
    <>
      {words}
      {number}
      {hint}
      <Wrong>{wrong}</Wrong>
      {some}
    </>
  );
  // The names stand beside the number, as they stand on the shelf.
  return (
    <Split
      list={
        <ListColumn
          head={
            <Box row gap={12} pb={6}>
              <Round icon="close" label="Close" onPress={leave} ground="fill" />
              <T k="h1" maxFontSizeMultiplier={1.2} style={{ flexShrink: 1 }}>
                Count the shelf
              </T>
            </Box>
          }
        >
          {names}
        </ListColumn>
      }
    >
      <SpotIs value={{ how: "beside", leave: null, close: leave }}>
        <Pane {...(field ? { field } : {})} gap={18} tall wide {...(shape === "wide" ? { aside: keys } : {})}>
          {shape === "wide" ? (
            shown
          ) : (
            // A tablet that stands has half of its height for this.
            <Box row at="start" gap={24}>
              <Box flex gap={14}>
                {shown}
              </Box>
              <View style={{ width: "48%" }}>{keys}</View>
            </Box>
          )}
        </Pane>
      </SpotIs>
    </Split>
  );
}
