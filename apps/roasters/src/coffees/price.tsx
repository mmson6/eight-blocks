import { type CoffeeSheet, type SizeOfCoffee, saveSize, whatItKeeps } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { TextInput } from "react-native";
import { useLeave } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Hint, Step, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { renewCoffees, useCoffee } from "./coffees";
import { oddPrice, saysWorth, worthOf } from "./price-rules";

/** What it costs, and what that leaves the shop (5.7). `size`: somebody tapped this one in the list of its sizes. */
export function PricePage({ id = "", size }: { readonly id?: string; readonly size?: string }) {
  const of = useCoffee(id);
  const name = of.data ? w.shortCoffee(of.data.name) : "Price";
  if (!of.data)
    return (
      <Pane title={name} leave="close" home={paths.coffees}>
        <Loaded of={of} needs="Its price">
          {() => null}
        </Loaded>
      </Pane>
    );
  return <Prices key={`${id} ${size}`} coffee={of.data} asked={size ?? null} />;
}

/** The most and the least that our server takes for a bag. */
const [STEP, LEAST, MOST] = [50, 100, 1_000_000];
/** A bag that somebody sells for the first time: 12 oz. */
const FIRST = { label: "12 oz", grams: 340 } as const;

function Prices({ coffee: c, asked }: { readonly coffee: CoffeeSheet; readonly asked: string | null }) {
  const { shop, seesMoney } = useShop();
  const leave = useLeave(paths.coffee(c.id));
  const { busy, wrong, run } = usePress();
  const [last, setLast] = useTyped(`price/${c.id}/size`, w.mainSize(c)?.id ?? "");
  const [at, setAt] = useState(asked ?? last);
  const size: SizeOfCoffee | null = c.sizes.find((s) => s.id === at) ?? c.sizes[0] ?? null;
  const [typed, setTyped] = useTyped<{ readonly of: string; readonly text: string } | null>(
    `price/${c.id}`,
    null,
  );
  const was = size?.cents ?? null;
  const text = typed?.of === (size?.id ?? "") ? typed.text : was === null ? "" : w.centsInField(was);
  const cents = w.centsTyped(text);
  const put = (next: string) => setTyped({ of: size?.id ?? "", text: next });
  const step = (by: number) => {
    feel.tick();
    const from = cents ?? was ?? 2000;
    // To the next half dollar, so nobody ends at $21.37.
    const next = by > 0 ? Math.floor(from / STEP) * STEP + STEP : Math.ceil(from / STEP) * STEP - STEP;
    put(w.centsInField(Math.max(LEAST, Math.min(MOST, next))));
  };
  const isNew = cents !== null && cents !== was;
  const isTooMuch = cents !== null && cents > MOST;
  /** The question that somebody has just read. With the second press they say yes to it. */
  const [read, setRead] = useState<string | null>(null);
  const odd = isNew && cents !== null ? oddPrice(was, cents) : null;
  const isAsking = odd !== null && read === odd;
  const save = () =>
    run(
      async () => {
        if (cents === null || cents < LEAST) return;
        await ask(saveSize, {
          params: { shop, id: c.id },
          body: {
            size: size?.id ?? null,
            label: size?.label ?? FIRST.label,
            grams: size?.grams ?? FIRST.grams,
            cents,
            grinds: size?.grinds ?? ["whole_bean", "drip", "espresso", "french_press"],
            available: size?.available ?? true,
          },
        });
        await renewCoffees();
        setTyped(null);
        feel.done();
        say(`${w.shortCoffee(c.name)} costs ${w.usd(cents)} now.`);
        leave();
      },
      (error) => (error.details.why === "there_already" ? "This size is there already." : null),
    );
  const isPhone = useShape() === "phone";
  return (
    <Pane
      title={w.shortCoffee(c.name)}
      leave="close"
      home={paths.coffee(c.id)}
      gap={14}
      long
      onRefresh={renewCoffees}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          {isAsking ? (
            <Hint icon="warning" shade="amber">
              {odd}
            </Hint>
          ) : null}
          <Button
            large
            busy={busy}
            off={!isNew || (cents ?? 0) < LEAST || isTooMuch}
            onPress={() => (odd && !isAsking ? setRead(odd) : void save())}
          >
            {isNew && cents !== null ? `${isAsking ? "Yes, it costs" : "Save"} ${w.usd(cents)}` : "Save"}
          </Button>
        </>
      }
    >
      {c.sizes.length > 1 ? (
        <Segments
          label="Size"
          options={c.sizes.map((s) => ({ key: s.id, name: s.label }))}
          value={size?.id ?? null}
          onChange={(id) => {
            setAt(id);
            setLast(id);
          }}
        />
      ) : null}
      <Box row at="center" spread="center" gap={isPhone ? 14 : 34} py={isPhone ? 6 : 18}>
        <Step
          sign="minus"
          label="50 cents less"
          off={(cents ?? LEAST + 1) <= LEAST}
          onPress={() => step(-1)}
        />
        <Typed text={text} onChange={put} />
        <Step sign="plus" label="50 cents more" off={(cents ?? 0) >= MOST} onPress={() => step(1)} />
      </Box>
      <T k="small" tone="soft" center>
        {isTooMuch
          ? `One bag costs at most ${w.price(MOST)} here.`
          : was === null
            ? `For a bag of ${FIRST.label}. Other sizes are on the page with everything about it.`
            : isNew && cents !== null
              ? `Now ${w.usd(was)}. Placed orders keep it. Regular orders pay it once more, then ${w.usd(cents)}.`
              : "Placed orders keep their price. Regular orders pay the old one once more."}
      </T>
      {seesMoney && size && cents && !isTooMuch ? <Leaves coffee={c} size={size} cents={cents} /> : null}
    </Pane>
  );
}

/** The price itself, as large as it is important. A tap on it opens the keys. */
function Typed({ text, onChange }: { readonly text: string; readonly onChange: (text: string) => void }) {
  const { c } = useLook();
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const size = isPhone ? 64 : 120 * scale;
  const shown = text.replace(/\.00$/, "");
  const [isTyping, setIsTyping] = useState(false);
  return (
    <TextInput
      accessibilityLabel="Price in dollars"
      value={isTyping ? `$${text}` : `$${shown}`}
      onChangeText={(next) => onChange(next.replace(/[^\d.]/g, "").slice(0, 7))}
      onFocus={() => setIsTyping(true)}
      onBlur={() => setIsTyping(false)}
      keyboardType="decimal-pad"
      inputMode="decimal"
      returnKeyType="done"
      selectTextOnFocus
      maxFontSizeMultiplier={1.1}
      style={{
        fontFamily: "InstrumentSans-Regular",
        fontSize: size,
        height: size * 1.25,
        letterSpacing: -size * 0.04,
        color: c.ink,
        textAlign: "center",
        minWidth: size * 1.7,
        maxWidth: size * 3.4,
        flexShrink: 1,
        padding: 0,
      }}
    />
  );
}

const PLACES = [
  ["counter", "At your counter"],
  ["again", "Here, somebody who buys again"],
  ["first", "Here, for the first time"],
] as const;
/** What a bag leaves after beans, bag, card and our share, and how that changes. */
function Leaves({
  coffee: c,
  size,
  cents,
}: {
  readonly coffee: CoffeeSheet;
  readonly size: SizeOfCoffee;
  readonly cents: number;
}) {
  const { shop } = useShop();
  const { c: colors, large } = useLook();
  const { data } = useAsk(
    whatItKeeps,
    { params: { shop, id: c.id }, query: { grams: size.grams, cents } },
    { keep: true, fresh: 300 },
  );
  const [before, after] = [size.keeps, data?.keeps ?? null];
  if (data && after === null)
    return (
      <Rows inset={62}>
        <Row
          title="What does a bag leave you?"
          sub="Type what your green coffee costs, and it stands here"
          picture={<Tile icon="chart" />}
          to={paths.web("/review/start/beans")}
        />
      </Rows>
    );
  if (!after) return null;
  const worth = before && cents !== size.cents ? worthOf(before.again, after.again) : null;
  return (
    <>
      <Card gap={0}>
        <Box row wrap at="end" spread="between" gap={12} pb={6} style={{ rowGap: 0 }}>
          <T k="row" w={600}>
            It leaves you
          </T>
          <T k="small" tone="soft">
            before rent and wages
          </T>
        </Box>
        {PLACES.map(([key, name]) => {
          const more = before ? after[key] - before[key] : 0;
          return (
            <Box
              key={key}
              row
              wrap={large}
              gap={12}
              py={9}
              style={{ borderTopWidth: 1, borderTopColor: colors.line, rowGap: 0 }}
            >
              {/* Three of them do not fit beside each other in very large letters. */}
              <T {...(large ? { style: { width: "100%" } } : { flex: true })}>{name}</T>
              <T k="row" w={600}>
                {w.usd(after[key])}
              </T>
              {more !== 0 ? (
                <T
                  k="small"
                  w={600}
                  color={more > 0 ? colors.onPaleGreen : colors.danger}
                  style={{ minWidth: 62, textAlign: "right" }}
                >
                  {`${more > 0 ? "+" : "−"}${w.usd(Math.abs(more))}`}
                </T>
              ) : null}
            </Box>
          );
        })}
      </Card>
      {worth ? (
        <Hint icon="chart" shade={worth.is === "nothing" ? "amber" : "blue"}>
          {saysWorth(worth)}
        </Hint>
      ) : null}
    </>
  );
}
