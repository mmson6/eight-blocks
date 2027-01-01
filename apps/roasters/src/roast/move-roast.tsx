import { cancelRoast, lookAtMove, moveRoast } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded, StillComing } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { closeAll } from "../kit/beside";
import { Choice, Hint } from "../kit/parts";
import { heads } from "../orders/people";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { calls, useLeaves } from "../taps/leaves";
import { personCount } from "../today/matters";
import { chooseDay, useRoast } from "./day";
import { REASONS, type Reason } from "./reasons";
import { whoMoves } from "./who-hears";

const OFF = "off";
/** A whole roast on another day, or called off. Everybody in it hears it (4.13). */
export function MoveRoastSheet() {
  const { on = "next" } = useLocalSearchParams<{ on: string }>();
  const { shop, work, can } = useShop();
  /** On their own phone everybody is themselves already. */
  const isShops = useTablet() !== null;
  const { of, plan } = useRoast(on);
  const [to, setTo] = useState<string | null>(null);
  const [reason, setReason] = useState<Reason | null>(null);
  const back = useBack(paths.roast);
  const { busy, wrong, run } = usePersonPress();
  const leaves = useLeaves();
  const id = plan?.id ?? "";
  const day = to === OFF ? null : to;
  const look = useAsk(
    lookAtMove,
    { params: { shop, id }, query: day ? { on: day } : {} },
    { when: id !== "" && can.manager, fresh: 10, keep: true },
  );
  if (!plan)
    return (
      <Sheet title="Another day?">
        <StillComing of={[of]} />
      </Sheet>
    );
  const title = `Not on ${w.nearDay(plan.on, work.today)}?`;
  if (!can.manager)
    return (
      <Sheet title={title}>
        <T k="h2">Only an owner or a manager moves a roast.</T>
        <T tone="soft">
          {`Everybody in it reads the new day, and may take the money back instead. ${isShops ? "Call one of them, or press “It is me” here." : "Call one of them."}`}
        </T>
        {isShops ? (
          <Button large to={paths.itsMe}>
            It is me
          </Button>
        ) : null}
      </Sheet>
    );
  const orders = look.data?.orders ?? plan.orders;
  const done = new Set(plan.coffees.filter((c) => c.roasted).map((c) => c.id));
  const open = plan.bagsToPack.filter((b) => !b.roasted && !done.has(b.product));
  // A gift without an address is in no list, and its giver hears it too.
  const people = open.length > 0 ? heads(whoMoves(open, day)) : orders;
  const days = (look.data?.days ?? []).filter((d) => d !== plan.on).slice(0, 5);
  const target = look.data?.to && look.data.to.on === day ? look.data.to : null;
  const save = () => {
    if (!reason || !to) return;
    const params = { shop, id: plan.id };
    const goes = () => {
      closeAll("roast");
      back();
    };
    if (people > 0) {
      const one = day
        ? calls("moveRoast", { params, body: { on: day, reason } })
        : calls("cancelRoast", { params, body: { reason } });
      const says = `We write to ${personCount(people)}`;
      if (leaves.run({ shop, says, calls: [one], left: () => chooseDay(day) })) goes();
      return;
    }
    void run(
      async () => {
        if (day) await ask(moveRoast, { params, body: { on: day, reason } });
        else await ask(cancelRoast, { params, body: { reason } });
        await renewWork();
        chooseDay(day);
        say(orders > 0 ? "Nobody gets their coffee later." : "Nobody had ordered for it.");
        goes();
      },
      (error) => (error.code === "too_late" ? "It is roasted already." : null),
    );
  };
  return (
    <Sheet
      title={title}
      footer={
        <>
          <Wrong>{wrong ?? leaves.wrong}</Wrong>
          <Button large off={!to || !reason} busy={busy} onPress={save}>
            {`${to === OFF ? "Call it off" : "Move it"}${people > 0 ? `, and tell ${personCount(people)}` : ""}`}
          </Button>
        </>
      }
    >
      <Loaded of={look} needs="The other days">
        {() => (
          <Rows inset={54}>
            {days.map((d) => (
              <Row
                key={d}
                strong
                title={
                  target?.joins && d === day
                    ? `Add it to the roast on ${w.nearDay(d, work.today)}`
                    : `Move it to ${w.longDay(d)}`
                }
                sub={
                  target && d === day
                    ? `Ready ${w.dayAndTime(target.pickupFrom, work.timeZone, work.today)}${target.boxesLater > 0 ? `. Boxes come ${w.count(target.boxesLater, "day")} later` : ""}`
                    : undefined
                }
                unmarked
                picture={<Choice on={to === d} />}
                ticked={to === d}
                onPress={() => setTo(d)}
              />
            ))}
            <Row
              strong
              title="Call it off"
              sub="Each customer chooses what happens"
              unmarked
              picture={<Choice on={to === OFF} />}
              ticked={to === OFF}
              onPress={() => setTo(OFF)}
            />
          </Rows>
        )}
      </Loaded>
      <Rows title="Why? Customers will read this">
        {REASONS.map((r) => (
          <Row key={r.key} title={r.says} on={r.key === reason} onPress={() => setReason(r.key)} />
        ))}
      </Rows>
      {people > 0 ? (
        <Hint>
          {to === OFF
            ? `${w.sentence(personCount(people))} ${people === 1 ? "chooses" : "choose"}: your next roast, another coffee, or the money.`
            : `${w.sentence(personCount(people))} ${people === 1 ? "hears" : "hear"} the new day and can take the money instead.${plan.movedBefore > 0 ? ` ${w.sentence(w.numberWord(plan.movedBefore))} of them ${plan.movedBefore === 1 ? "was" : "were"} moved before: without a yes the money goes back by itself.` : ""}`}
        </Hint>
      ) : null}
    </Sheet>
  );
}
