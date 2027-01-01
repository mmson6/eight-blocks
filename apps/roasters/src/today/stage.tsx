import { answerHere, askLater, getRoast, tickStopStep, type Waiting } from "@eightblocks/contracts";
import { OPENS_IN_MINUTES } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { useHoldsStill } from "@eightblocks/phone/kit/still";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import type { ComponentType } from "react";
import { heads } from "../orders/people";
import { paths } from "../paths";
import { askPulse } from "../shop/pulse";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { calls, useClock, useLeaves } from "../taps/leaves";
import { handOver, useTap } from "../taps/use-tap";
import { type Big, useAmber, useNowField, useRed } from "./big";
import { bagsIn, personCount, type Stage } from "./matters";

type Of = ComponentType<Big>;
/** On a tablet buttons stand beside each other, on a phone below each other. */
function Two({ children }: { readonly children: React.ReactNode }) {
  return (
    <Box row gap={8}>
      {children}
    </Box>
  );
}

/** "1 bag of Guji Hambela, 12 oz, whole bean" */
export const whatOf = (h: Waiting): string => {
  const all = h.orders.flatMap((o) => o.coffees);
  const [one] = all;
  if (all.length === 1 && one)
    return `${one.quantity > 1 ? `${one.quantity} × ` : ""}${w.shortCoffee(one.name)}, ${one.size}, ${w.grind(one.grind)}`;
  // Two orders of one person may have the same coffee in them.
  const names = new Map<string, number>();
  for (const { name, quantity } of all) names.set(name, (names.get(name) ?? 0) + quantity);
  return [...names].map(([name, n]) => `${n > 1 ? `${n} × ` : ""}${w.shortCoffee(name)}`).join(", ");
};
export const lookOf = (h: Waiting) => h.orders[0]?.coffees[0]?.look ?? { color: "straw" as const, bag: null };
/** Where all bags of somebody are handed over. */
export const theirPage = (h: Waiting) => {
  const numbers = h.orders.map((o) => o.number);
  return numbers.length > 1 ? paths.both(numbers) : paths.order(numbers[0] ?? "");
};

function Here({
  who: h,
  Of,
  needsCode,
}: {
  readonly who: Waiting;
  readonly Of: Of;
  readonly needsCode: boolean;
}) {
  const { work } = useShop();
  const go = useGo();
  const { busy, wrong, run } = useTap();
  const look = lookOf(h);
  const numbers = h.orders.map((o) => o.number);
  // A code, a bag that has to stay, or one that nobody finds: that has a page of its own.
  const isPlain = h.kind === "counter" && !needsCode && h.orders.every((o) => !o.stopped);
  const give = async () => {
    if (!isPlain) return go(theirPage(h));
    if (await run(handOver(numbers))) go(theirPage(h));
  };
  return (
    <Of
      field={fieldOf(look.color)}
      sign={{
        icon: h.kind === "not_found" ? "search" : "pin",
        says:
          h.kind === "not_found"
            ? "Here, and nobody finds the bag"
            : `Here since ${w.time(h.since, work.timeZone)}`,
        isBadge: true,
      }}
      title={h.name}
      sub={whatOf(h)}
      bag={look}
      buttons={
        <>
          <Wrong>{wrong}</Wrong>
          <Button kind="dark" large busy={busy} onPress={give}>
            {h.kind === "not_found" ? "Look for it" : "Hand over"}
          </Button>
        </>
      }
    />
  );
}

/** Somebody stands before a closed door that should be open (2.14). */
function Door({ who: h, Of }: { readonly who: Waiting; readonly Of: Of }) {
  const { shop, work } = useShop();
  const amber = useAmber();
  const { busy, wrong, run } = usePress();
  const first = w.firstName(h.name);
  const soon = () =>
    run(async () => {
      await ask(answerHere, { params: { shop, id: h.id }, body: { answer: "opens_soon" } });
      await askPulse(shop);
    });
  return (
    <Of
      field={amber}
      sign={{ icon: "pin", says: `${first} pressed “The shop is closed”` }}
      title={`${first} stands at your door.`}
      sub={
        h.opensAt
          ? `${first} reads that you open at ${w.time(h.opensAt, work.timeZone)}.`
          : "Your hours say that you are open now."
      }
      buttons={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={soon}>
            {`We open in ${OPENS_IN_MINUTES} minutes`}
          </Button>
          <Two>
            <Button kind="soft" flex to={paths.otherHours(work.today, "later")}>
              We open later
            </Button>
            <Button kind="soft" flex to={paths.otherHours(work.today, "closed")}>
              Closed today
            </Button>
          </Two>
          {h.orders[0] && work.can.write ? (
            <Button kind="plain" to={paths.write(h.orders[0].number)}>
              {`We are open. Write to ${first}`}
            </Button>
          ) : null}
        </>
      }
    />
  );
}

/** A roast was stopped, and its bags may still stand on the shelf (4.16). */
function OffTheShelf({
  stage: s,
  Of,
}: {
  readonly stage: Extract<Stage, { readonly is: "stop" }>;
  readonly Of: Of;
}) {
  const { shop } = useShop();
  const red = useRed();
  const go = useGo();
  const { busy, wrong, run } = usePress();
  const done = () =>
    run(async () => {
      await ask(tickStopStep, { params: { shop, id: s.id, step: "shelf" }, body: { done: true } });
      await renewWork();
      // What is left: the cafés, the sign, their own website.
      go(paths.stopped(s.id));
    });
  return (
    <Of
      field={red}
      sign={{ icon: "warning", says: s.why }}
      title={`${s.title}.`}
      sub={`${w.NOT_HAND_OVER}.`}
      isBeside
      buttons={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={done}>
            It is off the shelf
          </Button>
          <Button kind="soft" large to={paths.stopped(s.id)}>
            What else is to do
          </Button>
        </>
      }
    />
  );
}

/** The day of a roast is nearly over, and nobody has pressed "Everything is roasted" (2.4). */
function DidYouRoast({ on, people, Of }: { readonly on: string; readonly people: number; readonly Of: Of }) {
  const { shop, work } = useShop();
  const amber = useAmber();
  const go = useGo();
  const { busy, wrong, run } = usePress();
  const all = useTap();
  const { data: plan } = useAsk(getRoast, { params: { shop, on } }, { keep: true });
  const isToday = on === work.today;
  const yes = async () => {
    if (plan && (await all.run({ what: "roasted", roast: plan.id, products: null, on })))
      go(paths.roasted(on));
  };
  const later = () =>
    run(async () => {
      const { askAt } = await ask(askLater, { params: { shop }, body: { roastOn: on } });
      // Until then the plan of today stands here again.
      say(`We ask you again at ${w.time(askAt, work.timeZone)}.`);
      await renewWork();
    });
  return (
    <Of
      field={amber}
      sign={{
        icon: "clock",
        says: `${personCount(people)} ${people === 1 ? "has" : "have"} a bag in it`,
      }}
      title={isToday ? "Did you roast today?" : `Did you roast on ${w.nearDay(on, work.today)}?`}
      buttons={
        <>
          <Wrong>{all.wrong ?? wrong}</Wrong>
          <Button large off={!plan} busy={all.busy} onPress={yes}>
            Yes, all of it
          </Button>
          <Two>
            <Button kind="soft" flex to={paths.allRoasted(on)}>
              Only some
            </Button>
            <Button kind="soft" flex to={paths.moveRoast(on)}>
              Not today
            </Button>
          </Two>
          {isToday ? (
            <Button kind="plain" busy={busy} onPress={later}>
              Later tonight. Ask me again
            </Button>
          ) : null}
        </>
      }
    />
  );
}

/** The hour that was promised is over, and nobody has said that the bags stand there (2.12). */
function NotReady({
  stage,
  Of,
}: {
  readonly stage: Extract<Stage, { readonly is: "late_ready" }>;
  readonly Of: Of;
}) {
  const { shop, work } = useShop();
  const amber = useAmber();
  const { busy, wrong, run } = useTap();
  const leaves = useLeaves();
  const n = heads(stage.lines);
  const bags = bagsIn(stage.lines);
  const numbers = stage.lines.map((l) => l.number);
  const yes = async () => {
    if (await run({ what: "ready", numbers }))
      say(`${w.sentence(personCount(n))} ${n === 1 ? "hears" : "hear"} it right away.`);
  };
  const tell = (at: string) => {
    const one = calls("sayNewTime", { params: { shop }, body: { roastOn: null, numbers, at } });
    leaves.run({
      shop,
      says: `${w.sentence(personCount(n))} ${n === 1 ? "hears" : "hear"} it`,
      calls: [one],
    });
  };
  const isTold = useClock()?.calls.some((x) => x.call === "sayNewTime") ?? false;
  return (
    <Of
      field={amber}
      sign={{
        icon: "clock",
        says: `${personCount(n)} ${n === 1 ? "sees" : "see"} “It is not ready yet”`,
      }}
      title={
        n > 1
          ? "Are their bags on the shelf?"
          : `${bags === 1 ? "Is" : "Are"} ${w.firstName(stage.lines[0]?.name ?? "")}’s ${bags === 1 ? "bag" : "bags"} on the shelf?`
      }
      buttons={
        <>
          <Wrong>{wrong ?? leaves.wrong}</Wrong>
          <Two>
            <Button flex large busy={busy} onPress={yes}>
              {n > 1 ? `Yes, all ${n}` : bags === 1 ? "Yes, it is there" : "Yes, they are there"}
            </Button>
            {n > 1 ? (
              <Button kind="soft" flex large to={paths.shelfReady}>
                Only some
              </Button>
            ) : null}
          </Two>
          {stage.times.length > 0 && !isTold ? (
            <Box gap={8} pt={8}>
              <T k="h3">Not yet? Tell them when.</T>
              <T k="small">
                {`${stage.promised ? `You had promised ${w.time(stage.promised, work.timeZone)}. ` : ""}They hear about the new time right away.`}
              </T>
              <Two>
                {stage.times.map((at) => {
                  const day = w.dayAt(at, work.timeZone);
                  return (
                    <Button key={at} kind="soft" small flex onPress={() => tell(at)}>
                      {day === work.today ? w.time(at, work.timeZone) : w.sentence(w.when(day, work.today))}
                    </Button>
                  );
                })}
              </Two>
            </Box>
          ) : null}
        </>
      }
    />
  );
}

/** What is to be done now. `needsCode`: this shop asks for the code every time. */
export function StageShown({
  stage,
  of: Of,
  needsCode,
}: {
  readonly stage: Stage;
  readonly of: Of;
  readonly needsCode: boolean;
}) {
  const { work } = useShop();
  const now = useNowField();
  useHoldsStill("who" in stage ? stage.who.id : stage.is);
  switch (stage.is) {
    case "here":
      return <Here key={stage.who.id} who={stage.who} Of={Of} needsCode={needsCode} />;
    case "door":
      return <Door key={stage.who.id} who={stage.who} Of={Of} />;
    case "stop":
      return <OffTheShelf key={stage.id} stage={stage} Of={Of} />;
    case "late_roast":
      return <DidYouRoast on={stage.on} people={stage.people} Of={Of} />;
    case "late_ready":
      return <NotReady stage={stage} Of={Of} />;
    case "shelf":
      return (
        <Of
          field={now}
          sign={{ says: "For the shelf" }}
          end={stage.by ? `Promised for ${w.time(stage.by, work.timeZone)}` : undefined}
          amount={{
            n: String(stage.bags),
            unit: `${stage.bags === 1 ? "bag" : "bags"} for ${personCount(stage.people)}`,
          }}
          coffees={stage.coffees}
          isBeside
          buttons={
            <Button kind="white" large to={paths.shelfReady}>
              Put them on the shelf
            </Button>
          }
        />
      );
    case "count":
      return (
        <Of
          field={now}
          sign={{ says: "Before you close" }}
          end={`You close at ${w.time(stage.closes, work.timeZone)}`}
          amount={{ n: String(stage.bags), unit: `${stage.bags === 1 ? "bag" : "bags"} on the shelf` }}
          sub="Is a bag gone? Then somebody has it, and nobody pressed the button."
          isBeside
          buttons={
            <Button kind="white" large to={paths.closing}>
              Count the shelf
            </Button>
          }
        />
      );
    case "roast":
      return (
        <Of
          field={now}
          sign={{ says: "Roast today" }}
          end={stage.sub}
          amount={{ n: stage.pounds, unit: "lb green" }}
          coffees={stage.coffees}
          isBeside
          buttons={
            <Button kind="white" large to={paths.roast}>
              {stage.isBegun ? "Go on with the roast" : "Open the roast plan"}
            </Button>
          }
        />
      );
    case "pack":
      return (
        <Of
          field={now}
          sign={{ says: "Pack" }}
          end={stage.at ? `Roasted at ${w.time(stage.at, work.timeZone)}` : undefined}
          amount={{ n: String(stage.left), unit: stage.left === 1 ? "bag to pack" : "bags to pack" }}
          sub={
            stage.left < stage.of
              ? `${stage.of - stage.left} of ${stage.of} are done.`
              : `For ${personCount(stage.people)}.`
          }
          isBeside
          buttons={
            <Button kind="white" large to={paths.pack(stage.on)}>
              {stage.left < stage.of ? "Go on packing" : "Pack them"}
            </Button>
          }
        />
      );
    case "keep":
      return (
        <Of
          field={now}
          sign={{ says: "Just sold" }}
          amount={{ n: String(stage.bags), unit: stage.bags === 1 ? "ready bag" : "ready bags" }}
          sub={`${stage.bags === 1 ? "It still stands" : "They still stand"} with those that anybody can buy.`}
          coffees={stage.coffees}
          isBeside
          buttons={
            <Button kind="white" large to={stage.to}>
              {stage.bags === 1 ? "Set it aside" : "Set them aside"}
            </Button>
          }
        />
      );
    case "calm":
      return null;
  }
}
