import { markRoasted, type RoastPlan } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGo, useGoInstead } from "@eightblocks/phone/kit/go";
import { StillComing, troubleOf } from "@eightblocks/phone/kit/loaded";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { closeAll } from "../kit/beside";
import { Choice, Swatch, Tick } from "../kit/parts";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useTap } from "../taps/use-tap";
import { names, personCount } from "../today/matters";
import { useWork } from "../today/work";
import { useRoast } from "./day";
import { phaseOf } from "./plan";
import { REASONS, type Reason } from "./reasons";

type Coffee = RoastPlan["coffees"][number];
type Rest = "later" | "other_day" | "next";
const peopleFor = (plan: RoastPlan, coffees: readonly Coffee[]) => {
  const ids = new Set(coffees.map((c) => c.id));
  const lines = plan.bagsToPack.filter((b) => ids.has(b.product));
  return [
    ...new Map(lines.map((b) => [b.number, { number: b.number, name: b.name, called: b.called }])).values(),
  ];
};
/** Whoever has every bag now. An order with something missing waits, and hears it once. */
const whoHears = (plan: RoastPlan, done: readonly Coffee[]) => {
  const ids = new Set(done.map((c) => c.id));
  const waits = new Set(
    plan.bagsToPack.filter((b) => !b.roasted && !ids.has(b.product)).map((b) => b.number),
  );
  return peopleFor(plan, done).filter((p) => !waits.has(p.number));
};
const list = (coffees: readonly Coffee[]) => w.list(coffees.map((c) => w.shortCoffee(c.name)));

/** "What came out of the roaster?" One tap for all of it, or only some, and then what becomes of the rest (4.6, 4.19). */
export function AllRoastedSheet() {
  const { on } = useLocalSearchParams<{ on?: string }>();
  const { day } = useWork();
  // Siri and the menu of our icon name no day: then it is the roast of today, or the next one.
  const { of, plan } = useRoast(on ?? day.data?.roast?.on ?? "next");
  if (plan)
    return on || phaseOf(plan) === "now" ? <Asks key={plan.id} plan={plan} /> : <NotNow plan={plan} />;
  return (
    <Sheet title="Is it roasted?">
      {of.error && troubleOf(of.error) === "gone" ? (
        <T k="h2">No roast is planned.</T>
      ) : (
        <StillComing of={[of]} />
      )}
    </Sheet>
  );
}

/** Somebody said "All roasted" to Siri, and there is nothing to roast now. */
function NotNow({ plan }: { readonly plan: RoastPlan }) {
  const { work } = useShop();
  const instead = useGoInstead();
  const phase = phaseOf(plan);
  const day = w.onDay(plan.on, work.today);
  const [says, more] =
    phase === "roasted"
      ? [`The roast ${day} is roasted already.`, "Nothing more has to be said."]
      : phase === "off"
        ? [`The roast ${day} does not take place.`, "Everybody who had ordered was asked."]
        : [
            `The next roast is ${day === "today" ? day : `on ${day}`}.`,
            `Orders are open until ${w.deadline(plan.orderBy, work.timeZone, work.today)}.`,
          ];
  return (
    <Sheet
      title="Is it roasted?"
      footer={
        <Button large kind="soft" onPress={() => instead(paths.roast)}>
          See the roast
        </Button>
      }
    >
      <T k="h1">{says}</T>
      <T tone="soft">{more}</T>
    </Sheet>
  );
}

function Asks({ plan }: { readonly plan: RoastPlan }) {
  const { shop, work } = useShop();
  const go = useGo();
  const back = useBack(paths.roast);
  const { busy, wrong, run } = useTap();
  const press = usePersonPress();
  const open = plan.coffees.filter((c) => !c.roasted);
  const [without, setWithout] = useState<readonly string[]>([]);
  const [asksRest, setAsksRest] = useState(false);
  const [rest, setRest] = useState<Rest>("later");
  const [reason, setReason] = useState<Reason | null>(null);
  // After midnight, or on the next morning, somebody still says it for the day before. That day stands on every bag.
  const isLate = plan.on < work.today;
  const [day, setDay] = useState(isLate ? plan.on : work.today);
  const done = open.filter((c) => !without.includes(c.id));
  const others = open.filter((c) => without.includes(c.id));
  const hear = whoHears(plan, done).length;
  const finish = () => {
    feel.done();
    closeAll("roast");
    back();
  };
  const tapped = async () => {
    const products =
      others.length === 0 && open.length === plan.coffees.length ? null : done.map((c) => c.id);
    return run({ what: "roasted", roast: plan.id, products, on: day });
  };
  const all = async () => {
    if (await tapped()) finish();
  };
  const some = async () => {
    if (rest === "next") {
      if (!reason) return;
      await press.run(async () => {
        await ask(markRoasted, {
          params: { shop, id: plan.id },
          body: { products: done.map((c) => c.id), on: day, others: { to: "next_roast", reason } },
        });
        await renewWork();
        say(
          `${w.sentence(personCount(peopleFor(plan, others).length))} read that it comes with the next roast.`,
        );
        finish();
      });
      return;
    }
    if (!(await tapped())) return;
    finish();
    if (rest === "other_day") go(paths.moveRoast(plan.on));
  };
  const dayChoice = isLate ? (
    <Segments<string>
      label="When was it roasted?"
      value={day}
      onChange={setDay}
      options={[
        { key: plan.on, name: `On ${w.weekdayName(plan.on)}, ${w.monthDay(plan.on)}` },
        { key: work.today, name: "Today" },
      ]}
    />
  ) : null;

  if (asksRest) {
    const waits = peopleFor(plan, others);
    const both = waits.filter((p) => peopleFor(plan, done).some((x) => x.number === p.number));
    const choices: readonly (readonly [Rest, string, string])[] = [
      ["later", "Later today", "Nobody hears anything. We ask again this evening"],
      ["other_day", "Tomorrow, or on another day", "You choose the day. They can take the money instead"],
      ...(plan.next
        ? [
            [
              "next",
              `In the next roast, on ${w.weekdayName(plan.next)}`,
              "You say why. They can take the money instead",
            ] as const,
          ]
        : []),
    ];
    return (
      <Sheet
        title="Only some of it"
        gap={14}
        footer={
          <>
            <Wrong>{wrong ?? press.wrong}</Wrong>
            <Button
              large
              busy={busy || press.busy}
              off={rest === "next" && !reason}
              onPress={() => void some()}
            >
              {`${list(done)} ${done.length === 1 ? "is" : "are"} roasted`}
            </Button>
          </>
        }
      >
        <T k="h2">{`And ${list(others)}?`}</T>
        <T tone="soft">
          {waits.length === 0
            ? "Nobody here waits for it."
            : `${w.sentence(personCount(waits.length))} ${waits.length === 1 ? "waits" : "wait"} for it: ${names(waits)}.`}
        </T>
        <Rows inset={62}>
          {choices.map(([key, title, sub]) => (
            <Row
              key={key}
              strong
              title={title}
              sub={sub}
              unmarked
              picture={<Choice on={rest === key} />}
              ticked={rest === key}
              onPress={() => setRest(key)}
            />
          ))}
        </Rows>
        {rest === "next" ? (
          <Rows title="Why? They will read this">
            {REASONS.map((r) => (
              <Row key={r.key} title={r.says} on={r.key === reason} onPress={() => setReason(r.key)} />
            ))}
          </Rows>
        ) : null}
        <T k="small" tone="soft">
          {`${hear === 0 ? "Nobody waits for the rest." : `${w.sentence(personCount(hear))} ${hear === 1 ? "hears" : "hear"} in ten minutes that theirs is roasted.`}${both[0] ? ` ${w.firstName(both[0].called)} waits for all bags.` : ""}`}
        </T>
      </Sheet>
    );
  }

  const isAll = others.length === 0;
  return (
    <Sheet title="Is it roasted?" gap={14}>
      <T k="h1">What came out of the roaster?</T>
      {dayChoice}
      <Rows>
        {open.map((c) => {
          const isIn = !without.includes(c.id);
          return (
            <Row
              key={c.id}
              strong
              title={c.name}
              sub={c.bags > 0 ? `${w.count(c.bags, "bag")} for people here` : "For your own bags"}
              picture={
                <Box row gap={12}>
                  <Tick on={isIn} size={34} />
                  <Swatch color={c.look.color} h={32} />
                </Box>
              }
              ticked={isIn}
              onPress={() => {
                feel.tick();
                setWithout(isIn ? [...without, c.id] : without.filter((x) => x !== c.id));
              }}
            />
          );
        })}
      </Rows>
      {open.length === 0 ? <T tone="soft">All of it is roasted already.</T> : null}
      <T k="small" tone="soft">
        {hear === 0
          ? "Nobody waits for a bag of it."
          : `${w.sentence(personCount(hear))} ${hear === 1 ? "hears" : "hear"} about it in ten minutes. Until then you can take it back.`}
      </T>
      <Wrong>{wrong}</Wrong>
      <Box gap={8}>
        <Button
          large
          busy={busy}
          off={done.length === 0}
          onPress={() => (isAll ? void all() : setAsksRest(true))}
        >
          {isAll ? "Yes, all of it" : done.length === 0 ? "Nothing yet" : `Only ${list(done)}`}
        </Button>
        {isAll && open.length > 1 ? (
          <Button kind="plain" onPress={() => setWithout(open.map((c) => c.id))}>
            Only some of it
          </Button>
        ) : null}
      </Box>
    </Sheet>
  );
}
