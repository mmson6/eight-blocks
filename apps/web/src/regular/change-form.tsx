"use client";

import {
  ApiError,
  changeRegular,
  type EveryWeeks,
  lookAtRegularChange,
  type RegularChoices,
  type RegularOrderPage,
  type RegularWish,
  type SavedAddress,
} from "@eightblocks/contracts";
import { changesFrom } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Choices,
  Inline,
  Muted,
  Note,
  Panel,
  Row,
  Segments,
  Select,
  Stack,
  Stepper,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Coffee = RegularChoices["coffees"][number];

/** What stays the same when somebody picks another coffee: the size and the grind, as far as it has them. */
const fitting = (coffee: Coffee, was: RegularWish, sizeLabel: string): RegularWish => {
  const size =
    coffee.sizes.find((s) => s.variantId === was.variantId) ??
    coffee.sizes.find((s) => s.label === sizeLabel) ??
    coffee.sizes[0];
  return {
    ...was,
    variantId: size?.variantId ?? was.variantId,
    grind: size?.grinds.includes(was.grind) ? was.grind : (size?.grinds[0] ?? was.grind),
    everyWeeks: coffee.rhythms.includes(was.everyWeeks)
      ? was.everyWeeks
      : (coffee.rhythms.at(-1) ?? was.everyWeeks),
  };
};
const whyNot = (error: ApiError): string | null => {
  const why = (error.details as { why?: string }).why;
  if (why === "goes_on_already")
    return "You get exactly this regularly already. Change the other one instead.";
  switch (error.code) {
    case "does_not_ship_there":
      return "Our roasters do not ship there yet. Pick another address, or pick it up.";
    case "sold_out":
      return "This coffee is over. Pick another one.";
    case "too_late":
      return "Orders for this roast have closed. Your change can count from the next one, so load the page again.";
    default:
      return null;
  }
};

export function ChangeRegular({
  order: o,
  choices,
  addresses,
}: {
  readonly order: RegularOrderPage;
  readonly choices: RegularChoices;
  readonly addresses: readonly SavedAddress[];
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [wish, setWish] = useState<RegularWish>(() => {
    const now: RegularWish = {
      variantId: o.variantId,
      grind: o.grind,
      quantity: o.quantity,
      everyWeeks: o.everyWeeks,
      // The shop may have stopped shipping, or closed its counter, since they said how they want it.
      get: choices.ways.includes(o.get) ? o.get : (choices.ways[0] ?? o.get),
      addressId: o.address?.id ?? addresses[0]?.id ?? null,
    };
    // The coffee they had may be over. Then the first one that there is.
    const own = choices.coffees.find((c) => c.id === o.coffee.id) ?? choices.coffees[0];
    return own ? fitting(own, now, o.size) : now;
  });
  const [each, setEach] = useState<{ readonly for: string; readonly cents: number } | null>(null);
  const key = JSON.stringify(wish);
  const noAddress = wish.get === "shipping" && wish.addressId === null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the wish
  useEffect(() => {
    if (noAddress) return;
    let gone = false;
    setWrong("");
    askApi(lookAtRegularChange, { params: { id: o.id }, body: wish }).then(
      ({ eachCents }) => !gone && setEach({ for: key, cents: eachCents }),
      (error) => !gone && setWrong((error instanceof ApiError && whyNot(error)) || wentWrong(error)),
    );
    return () => {
      gone = true;
    };
  }, [key, noAddress]);

  const coffee = choices.coffees.find((c) => c.sizes.some((s) => s.variantId === wish.variantId));
  const size = coffee?.sizes.find((s) => s.variantId === wish.variantId);
  if (!coffee || !size) {
    return (
      <Note kind="look" title={`${w.shortShop(o.coffee.shop.name)} has no coffee for this right now`}>
        <span>Nothing is charged while there is none. You can also stop it.</span>
        <div style={{ paddingTop: 8 }}>
          <ButtonLink look="second" small to={paths.regular(o.id, "", { look: "stop" })}>
            Stop it
          </ButtonLink>
        </div>
      </Note>
    );
  }
  const known = each?.for === key ? each.cents : null;
  const change = (c: Partial<RegularWish>) => setWish((was) => ({ ...was, ...c }));
  const next = changesFrom(o.turns);

  const save = () => {
    if (known === null) return;
    void run(
      async () => {
        const { bank } = await askApi(changeRegular, {
          params: { id: o.id },
          body: { ...wish, eachCents: known },
        });
        router.push(paths.regular(o.id, "", bank === "card_failed" ? { look: "card" } : {}));
        router.refresh();
      },
      (error) => {
        if (error.code !== "total_changed") return whyNot(error);
        const now = (error.details as { eachCents?: number }).eachCents ?? 0;
        setEach({ for: key, cents: now });
        return `The price changed a moment ago. It is ${w.usd(now)} each time now. Press once more if that is fine.`;
      },
    );
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Stack gap={24}>
        <Select
          label="Coffee"
          value={coffee.id}
          onChange={(e) => {
            const to = choices.coffees.find((c) => c.id === e.target.value);
            if (to) setWish((was) => fitting(to, was, size.label));
          }}
          options={choices.coffees.map((c) => ({ value: c.id, label: c.name }))}
        />
        <Row gap={14} wrap>
          <Select
            className="grow"
            label="Size"
            value={size.variantId}
            onChange={(e) => {
              const to = coffee.sizes.find((s) => s.variantId === e.target.value);
              if (to)
                change({
                  variantId: to.variantId,
                  grind: to.grinds.includes(wish.grind) ? wish.grind : (to.grinds[0] ?? wish.grind),
                });
            }}
            options={coffee.sizes.map((s) => ({
              value: s.variantId,
              label: `${s.label}, ${w.price(s.priceCents)}`,
            }))}
          />
          <Select
            className="grow"
            label="Grind"
            value={wish.grind}
            onChange={(e) => change({ grind: e.target.value })}
            options={size.grinds.map((g) => ({ value: g, label: w.sentence(w.grind(g)) }))}
          />
        </Row>
        <Stack gap={10}>
          <Text strong>How many each time</Text>
          <div>
            <Stepper
              label={coffee.name}
              value={wish.quantity}
              onChange={(quantity) => change({ quantity })}
            />
          </div>
        </Stack>
        <Choices
          name="every-weeks"
          legend="How often"
          value={String(wish.everyWeeks)}
          onChange={(n) => change({ everyWeeks: Number(n) as EveryWeeks })}
          options={coffee.rhythms.map((n) => ({ value: String(n), title: w.sentence(w.everyWeeks(n)) }))}
        />
        {choices.ways.length > 1 ? (
          <Segments
            label="How to get it"
            value={wish.get}
            onChange={(get) => change({ get })}
            options={[
              { value: "pickup", label: "Pickup" },
              { value: "shipping", label: "Ship" },
            ]}
          />
        ) : wish.get !== o.get ? (
          <Note
            kind="look"
            title={w.wayIsOver("way", w.shortShop(o.coffee.shop.name), o.get).title}
            live={false}
          >
            {wish.get === "pickup" ? "From now on you pick it up there." : "From now on it comes by mail."}
          </Note>
        ) : null}
        {wish.get === "pickup" ? null : addresses.length > 0 ? (
          <Stack gap={6}>
            <Select
              label="Ship to"
              value={wish.addressId ?? ""}
              onChange={(e) => change({ addressId: e.target.value })}
              options={addresses.map((a) => ({
                value: a.id,
                label: `${a.recipient}, ${[a.street, a.unit].filter(Boolean).join(", ")}, ${a.city}`,
              }))}
            />
            <Muted size={14}>
              <Inline to={paths.address(undefined, o.id)}>Add an address</Inline>
            </Muted>
          </Stack>
        ) : (
          <Note kind="look" title="Where should it go?" live={false}>
            <span>You keep no address yet.</span>
            <div style={{ paddingTop: 8 }}>
              <ButtonLink look="second" small to={paths.address(undefined, o.id)}>
                Add an address
              </ButtonLink>
            </div>
          </Note>
        )}
        <Panel>
          <Stack gap={4}>
            <Text strong>
              {known === null ? "One moment" : `${w.usd(known)} plus tax`}, {w.everyWeeks(wish.everyWeeks)}
            </Text>
            <Muted size={15}>
              {next ? `It counts from the roast on ${w.day(next.on, o.today)}. ` : ""}
              You can skip, change or stop it until orders for a roast close.
            </Muted>
          </Stack>
        </Panel>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy} disabled={known === null}>
            Save{known === null ? "" : `, ${w.usd(known)} each time`}
          </Button>
          <ButtonLink look="second" to={paths.regular(o.id)}>
            Cancel
          </ButtonLink>
        </Row>
      </Stack>
    </form>
  );
}
