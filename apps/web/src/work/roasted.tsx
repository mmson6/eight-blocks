"use client";

import {
  markReady,
  markRoasted,
  type RoastPlan,
  roastEarly,
  tickPacked,
  undoRoasted,
} from "@eightblocks/contracts";
import { UNDO_MINUTES } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Check,
  Choices,
  Muted,
  P,
  Select,
  Sheet,
  Stack,
  TextArea,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useAtOnce, useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { Do } from "./buttons";
import { SHOP_REASONS, type ShopReason } from "./line-words";
import { packed, rowKey, waitForAnother } from "./pack-lines";

/** Pressed after midnight, or on the next morning. The day stands on every bag, so it is asked and never guessed. */
function useRoastedOn(plan: RoastPlan, today: string) {
  const [on, setOn] = useState(plan.on);
  const isLater = plan.on < today;
  return {
    isLater,
    said: isLater ? { on } : {},
    ask: isLater ? (
      <Choices
        name="roasted-on"
        legend="When was it roasted? This day goes on every bag"
        value={on}
        onChange={setOn}
        options={daysFrom(plan.on, today).map((d) => ({ value: d, title: w.longDay(d) }))}
      />
    ) : null,
  };
}

export function AllRoasted({
  shop,
  plan,
  today,
  open: first,
}: {
  readonly shop: string;
  readonly plan: RoastPlan;
  readonly today: string;
  readonly open: boolean;
}) {
  const [open, setOpen] = useState(first);
  const { isLater, said, ask } = useRoastedOn(plan, today);
  const later = waitForAnother(plan).size;
  const button = (
    <Do
      full
      work={async () => {
        await askApi(markRoasted, {
          params: { shop, id: plan.id },
          body: { products: null, ...said },
        });
        setOpen(false);
      }}
    >
      {open ? "Yes, all roasted" : "All roasted"}
    </Do>
  );
  if (isLater && !open)
    return (
      <Button full onClick={() => setOpen(true)}>
        All roasted
      </Button>
    );
  return open ? (
    <Sheet title="Is everything out of the roaster?" onClose={() => setOpen(false)}>
      <P>
        {w.count(
          plan.pack.reduce((n, p) => n + p.quantity, 0),
          "bag",
        )}{" "}
        in {w.count(plan.orders, "order")}. {plan.orders === 1 ? "The customer gets" : "The customers get"} an
        email {w.minutesLong(UNDO_MINUTES)} later. Until then you can undo it.
        {later > 0
          ? ` ${w.sentence(w.count(later, "order"))} ${later === 1 ? "is" : "are"} not complete yet, and ${later === 1 ? "hears" : "hear"} of it once the rest is there.`
          : ""}
      </P>
      {ask}
      {button}
      <ButtonLink look="second" full to={paths.shop(shop, `roasts/${plan.on}/some`)}>
        Only some of it
      </ButtonLink>
    </Sheet>
  ) : (
    button
  );
}

/** The day of the plan, and those after it until today. More than three nobody can tell apart anymore. */
const daysFrom = (from: string, today: string): string[] => {
  const days = [from];
  while (days.length < 4 && (days.at(-1) ?? today) < today) days.push(w.plusDays(days.at(-1) ?? today, 1));
  return days;
};

/** Thursday's coffee on Wednesday, because of a holiday or a repair (roasters 4.11). */
export function RoastItToday({ shop, plan }: { readonly shop: string; readonly plan: RoastPlan }) {
  const [open, setOpen] = useState(false);
  const regular = plan.regular.reduce((n, r) => n + r.bags, 0);
  return (
    <>
      <Button look="second" full onClick={() => setOpen(true)}>
        Roast it today
      </Button>
      {open ? (
        <Sheet title="Roast it today?" onClose={() => setOpen(false)}>
          <P>
            Orders for {w.longDay(plan.on)} close now.
            {regular > 0
              ? ` The regular orders of that day come along: ${w.count(regular, "bag")}. They are in the plan in a minute.`
              : ""}{" "}
            What comes in later goes into the roast after it.
          </P>
          <Do
            full
            work={async () => {
              await askApi(roastEarly, { params: { shop, id: plan.id } });
              setOpen(false);
            }}
            words={{ changed_meanwhile: "Orders for it are closed already." }}
          >
            Close orders and roast today
          </Do>
          <Button look="second" full onClick={() => setOpen(false)}>
            Not today
          </Button>
        </Sheet>
      ) : null}
    </>
  );
}

export const UndoRoasted = ({ shop, id }: { readonly shop: string; readonly id: string }) => (
  <Do
    look="second"
    small
    work={() => askApi(undoRoasted, { params: { shop, id } })}
    words={{ too_late: `${w.sentence(w.minutesLong(UNDO_MINUTES))} are over, and the emails are out.` }}
  >
    Undo
  </Do>
);

/** What is roasted goes into bags. Ticks are only for whoever packs; the button tells people (Web 7.5). */
export function PackList({ shop, plan }: { readonly shop: string; readonly plan: RoastPlan }) {
  const router = useRouter();
  // As the server has them: every device of the shop shows the same ticks.
  const [mine, setMine] = useState<ReadonlyMap<string, boolean>>(new Map());
  const { wrong: notKept, save } = useAtOnce();
  const { busy, wrong, run } = useCall();
  const bagsOfRow = (key: string) =>
    plan.bagsToPack.filter((b) => b.roasted && rowKey({ coffee: b.coffee, size: b.size }) === key);
  const isDone = (key: string): boolean => {
    const own = mine.get(key);
    if (own !== undefined) return own;
    const bags = bagsOfRow(key);
    return bags.length > 0 && bags.every((b) => b.packed !== null);
  };
  const tick = (key: string) => {
    const packedNow = !isDone(key);
    const say = (value: boolean | null) =>
      setMine((before) => {
        const next = new Map(before);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      });
    say(packedNow);
    save(
      async () => {
        const bags = bagsOfRow(key).map(({ item, bag }) => ({ item, bag }));
        if (bags.length > 0)
          await askApi(tickPacked, { params: { shop }, body: { bags, packed: packedNow } });
      },
      () => say(null),
    );
  };
  const roasted = plan.pack.filter((p) => p.roasted);
  // A bag whose order waits for another roast is packed today, too. It is ready with the other one.
  const later = waitForAnother(plan);
  const waiting = roasted.filter(
    (p) => plan.toSetAside.includes(p.number) || plan.toShip.includes(p.number) || later.has(p.number),
  );
  const keep = waiting.filter((p) => later.has(p.number)).reduce((n, p) => n + p.quantity, 0);
  const rows = packed(waiting);
  const done = rows.filter((r) => isDone(r.key)).map((r) => r.key);
  // With ticks only the orders whose bags are all packed. Without any, all of them.
  const ready = plan.toSetAside.filter(
    (number) => done.length === 0 || rows.every((r) => !r.numbers.includes(number) || done.includes(r.key)),
  );
  const bags = waiting.reduce((n, p) => n + p.quantity, 0);
  const tell = () =>
    run(async () => {
      await askApi(markReady, { params: { shop }, body: { numbers: ready } });
      router.refresh();
    });
  return (
    <Stack gap={12} as="section" className="narrow-tool">
      <Title>Pack {w.count(bags, "bag")}</Title>
      <div className="checks">
        {rows.map((r) => (
          <Check
            key={r.key}
            checked={done.includes(r.key)}
            onChange={() => tick(r.key)}
            sub={[r.whole ? `${r.whole} whole bean` : null, r.ground || null].filter(Boolean).join(", ")}
          >
            {r.name} × {r.bags}
          </Check>
        ))}
      </div>
      {keep > 0 ? (
        <Muted as="p">
          {w.sentence(w.count(keep, "bag"))} {keep === 1 ? "stays" : "stay"} with you until the order is
          complete.
        </Muted>
      ) : null}
      <Stack gap={10}>
        {plan.toSetAside.length > 0 ? (
          <Button full busy={busy} disabled={ready.length === 0} onClick={tell}>
            Tell {w.count(ready.length, "pickup customer")} it is ready
          </Button>
        ) : null}
        <Wrong>{wrong || notKept}</Wrong>
        {plan.toShip.length > 0 ? (
          <ButtonLink look="second" full to={paths.shop(shop, "labels")}>
            Print {w.count(plan.toShip.length, "shipping label")}
          </ButtonLink>
        ) : null}
        <ButtonLink look="second" full to={paths.shop(shop, "stickers", { roast: plan.on })}>
          Stickers for the bags
        </ButtonLink>
      </Stack>
    </Stack>
  );
}

/** What came out of the roaster, and what becomes of the rest (Web 7.17). */
export function OnlySome({
  shop,
  plan,
  today,
}: {
  readonly shop: string;
  readonly plan: RoastPlan;
  readonly today: string;
}) {
  const router = useRouter();
  const { said, ask } = useRoastedOn(plan, today);
  // Also what only cafés or the shop itself get: what nobody ticks goes on with the rest.
  const mine = plan.coffees.filter((c) => !c.roasted);
  const [done, setDone] = useState<readonly string[]>(mine.slice(0, 1).map((c) => c.id));
  const [to, setTo] = useState<"later_today" | "next_roast">("later_today");
  const [reason, setReason] = useState<ShopReason>("bad_batch");
  const [note, setNote] = useState("");
  const { busy, wrong, run } = useCall();
  const rest = mine.filter((c) => !done.includes(c.id));
  const ordersOf = (ids: readonly string[]) => {
    const names = plan.coffees.filter((c) => ids.includes(c.id)).map((c) => c.name);
    return new Set(plan.pack.filter((p) => names.includes(p.coffee)).map((p) => p.number)).size;
  };
  const told = ordersOf(done) + (to === "next_roast" ? ordersOf(rest.map((c) => c.id)) : 0);
  const save = () =>
    run(async () => {
      await askApi(markRoasted, {
        params: { shop, id: plan.id },
        body: {
          products: [...done],
          ...said,
          others: rest.length > 0 ? { to, reason, note: note.trim() || null } : null,
        },
      });
      router.push(paths.shop(shop, `roasts/${plan.on}`));
    });
  return (
    <Stack gap={20}>
      <div className="checks checks--lined">
        {mine.map((c) => (
          <Check
            key={c.id}
            checked={done.includes(c.id)}
            onChange={() => setDone(done.includes(c.id) ? done.filter((x) => x !== c.id) : [...done, c.id])}
            sub={c.bags > 0 ? `${w.count(c.bags, "bag")}, ${w.count(c.orders, "order")}` : w.notForHere(c)}
          >
            {c.name}
          </Check>
        ))}
      </div>
      {ask}
      {rest.length > 0 && done.length > 0 ? (
        <>
          <Choices
            name="rest"
            legend={`${w.list(rest.map((c) => c.name))} ${rest.length === 1 ? "is" : "are"} not done. What now?`}
            value={to}
            onChange={setTo}
            options={[
              { value: "later_today", title: "Later today", detail: "Nobody is told anything" },
              ...(plan.next
                ? [
                    {
                      value: "next_roast" as const,
                      title: `In the next roast, ${w.day(plan.next, today)}`,
                      detail: `${w.count(ordersOf(rest.map((c) => c.id)), "customer")} ${ordersOf(rest.map((c) => c.id)) === 1 ? "gets" : "get"} a new date and can take a refund instead`,
                    },
                  ]
                : []),
            ]}
          />
          {to === "next_roast" ? (
            <Stack gap={14}>
              <Select
                label="Why? They read this"
                value={reason}
                onChange={(e) => setReason(e.target.value as ShopReason)}
                options={SHOP_REASONS.map((r) => ({ ...r }))}
              />
              {reason === "other" ? (
                <TextArea
                  label="In your words"
                  rows={2}
                  maxLength={280}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              ) : null}
            </Stack>
          ) : null}
        </>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <div>
        <Button full="phone" busy={busy} disabled={done.length === 0} onClick={save}>
          {told === 0 ? "Save" : `Save and tell ${w.count(told, "customer")}`}
        </Button>
      </div>
    </Stack>
  );
}
