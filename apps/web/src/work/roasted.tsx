"use client";

import { markReady, markRoasted, type RoastPlan, undoRoasted } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Choices,
  P,
  Select,
  Sheet,
  Stack,
  TextArea,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { Do } from "./buttons";
import { SHOP_REASONS, type ShopReason } from "./line-words";
import { packed } from "./pack-lines";

const TOO_SOON = "This roast is not due yet.";

export function AllRoasted({
  shop,
  plan,
  open: first,
}: {
  readonly shop: string;
  readonly plan: RoastPlan;
  readonly open: boolean;
}) {
  const [open, setOpen] = useState(first);
  const button = (
    <Do
      full
      work={async () => {
        await askApi(markRoasted, { params: { shop, id: plan.id }, body: { products: null } });
        setOpen(false);
      }}
      words={{ too_late: TOO_SOON }}
    >
      {open ? "Yes, all roasted" : "All roasted"}
    </Do>
  );
  return open ? (
    <Sheet title="Is everything out of the roaster?" onClose={() => setOpen(false)}>
      <P>
        {w.count(
          plan.pack.reduce((n, p) => n + p.quantity, 0),
          "bag",
        )}{" "}
        in {w.count(plan.orders, "order")}. The customers get their email ten minutes later. Until then you
        can undo it.
      </P>
      {button}
      <ButtonLink look="second" full to={paths.shop(shop, `roasts/${plan.on}/some`)}>
        Only some of it
      </ButtonLink>
    </Sheet>
  ) : (
    button
  );
}

export const UndoRoasted = ({ shop, id }: { readonly shop: string; readonly id: string }) => (
  <Do
    look="second"
    small
    work={() => askApi(undoRoasted, { params: { shop, id } })}
    words={{ too_late: "Ten minutes are over, and the emails are out." }}
  >
    Undo
  </Do>
);

/** What is roasted goes into bags. Ticks are only for whoever packs; the button tells people (Web 7.5). */
export function PackList({ shop, plan }: { readonly shop: string; readonly plan: RoastPlan }) {
  const router = useRouter();
  const place = `eb_packed_${plan.id}`;
  const [done, setDone] = useState<readonly string[]>([]);
  const { busy, wrong, run } = useCall();
  useEffect(() => {
    try {
      setDone(JSON.parse(window.localStorage.getItem(place) ?? "[]") as string[]);
    } catch {
      // Nothing kept, nothing lost: they are ticks on a list.
    }
  }, [place]);
  const tick = (key: string) => {
    const next = done.includes(key) ? done.filter((k) => k !== key) : [...done, key];
    setDone(next);
    try {
      window.localStorage.setItem(place, JSON.stringify(next));
    } catch {
      // The same.
    }
  };
  const roasted = plan.pack.filter((p) => p.roasted);
  const waiting = roasted.filter((p) => plan.toSetAside.includes(p.number) || plan.toShip.includes(p.number));
  const rows = packed(waiting);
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
      <Stack gap={10}>
        {plan.toSetAside.length > 0 ? (
          <Button full busy={busy} disabled={ready.length === 0} onClick={tell}>
            Tell {w.count(ready.length, "pickup customer")} it is ready
          </Button>
        ) : null}
        <Wrong>{wrong}</Wrong>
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
  const mine = plan.coffees.filter((c) => c.bags > 0 && !c.roasted);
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
    run(
      async () => {
        await askApi(markRoasted, {
          params: { shop, id: plan.id },
          body: {
            products: [...done],
            others: rest.length > 0 ? { to, reason, note: note.trim() || null } : null,
          },
        });
        router.push(paths.shop(shop, `roasts/${plan.on}`));
      },
      (error) => (error.code === "too_late" ? TOO_SOON : null),
    );
  return (
    <Stack gap={20}>
      <div className="checks checks--lined">
        {mine.map((c) => (
          <Check
            key={c.id}
            checked={done.includes(c.id)}
            onChange={() => setDone(done.includes(c.id) ? done.filter((x) => x !== c.id) : [...done, c.id])}
            sub={`${w.count(c.bags, "bag")}, ${w.count(c.orders, "order")}`}
          >
            {c.name}
          </Check>
        ))}
      </div>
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
