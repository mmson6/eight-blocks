import { changeOrder, type InputOf, type Order } from "@eightblocks/contracts";
import { placeOf } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { CoffeeLine } from "@eightblocks/phone/kit/coffee";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { type PickedAddress, useAddress } from "../checkout/address-pick";
import { typedOf } from "../checkout/state";
import { paths } from "../paths";
import { renewOrders, useOrder } from "./use-order";
import { coffeesOf, zoneOf } from "./words";

/** "Change this order", until the order-by time (App 5.30). */
export function ChangeScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const page = useOrder(number);
  if (!page.data)
    return (
      <Page title="Change this order" home={paths.order(number)}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  return <Form order={page.data} />;
}

type Body = InputOf<typeof changeOrder>["body"];

function Form({ order: o }: { readonly order: Order }) {
  const router = useRouter();
  const go = useGo();
  const { busy, wrong, run } = usePress();
  const { today } = o;
  const [grinds, setGrinds] = useState<Readonly<Record<string, string>>>(
    Object.fromEntries(o.items.map((i) => [i.id, i.grind])),
  );
  const [name, setName] = useState((o.get === "pickup" ? o.pickup?.name : o.shipTo?.recipient) ?? "");
  const [get, setGet] = useState<"pickup" | "shipping">(o.get);
  const waits = placeOf(o.state).is === "waits_for_address";
  const address = useAddress({
    saved: [],
    typed: o.shipTo?.street ? typedOf(o.shipTo) : null,
    name: o.shipTo?.recipient ?? o.gift?.to ?? "",
    region: o.shop.region,
  });
  const shipsHere = o.get === "shipping" && get === "shipping";
  const aside = o.items.filter((i) => i.isSetAside);
  const nameStays = aside.length > 0 && o.get === "pickup" && get === "pickup";

  const send = (to: PickedAddress | null) => {
    const changed = Object.fromEntries(
      o.items.filter((i) => grinds[i.id] !== i.grind).map((i) => [i.id, grinds[i.id] ?? i.grind]),
    );
    const now = o.shipTo?.street ? { ...typedOf(o.shipTo), recipient: o.shipTo.recipient } : null;
    const isOther =
      to !== null &&
      (!now ||
        [
          to.body.street,
          to.body.unit ?? "",
          to.body.city,
          to.body.region,
          to.body.postalCode,
          to.body.recipient,
        ].join() !== [now.street, now.unit, now.city, now.region, now.postalCode, now.recipient].join());
    const body: Body = {
      ...(Object.keys(changed).length > 0 ? { grinds: changed as NonNullable<Body["grinds"]> } : {}),
      ...(o.get === "pickup" && name.trim() !== o.pickup?.name ? { name: name.trim() } : {}),
      ...(o.get === "shipping" && get === "pickup" ? { get: "pickup" as const, name: name.trim() } : {}),
      ...(shipsHere && isOther && to ? { address: to.body } : {}),
    };
    void run(
      async () => {
        if (Object.keys(body).length > 0) {
          await ask(changeOrder, { params: { number: o.number }, body });
          feel.done();
          await renewOrders();
          say("Changed");
        }
        // Another way costs postage. That is paid on a page of its own.
        if (o.get === "pickup" && get === "shipping") router.replace(paths.ship(o.number));
        else router.dismissTo(paths.order(o.number));
      },
      (error) => {
        if (address.doubt(error, send)) return " ";
        if (error.code === "does_not_ship_there")
          return "Our roasters do not ship there yet. Nothing was changed.";
        if (error.code === "too_late") return "The roaster is already at work on it. Nothing was changed.";
        if (error.code === "update_needed") {
          go(paths.update);
          return " ";
        }
        return null;
      },
    );
  };
  const save = () => {
    if (!shipsHere) return name.trim() ? send(null) : undefined;
    const to = address.take();
    if (to) send(to);
  };
  const mayChooseHow = !o.gift && (o.get === "shipping" || o.shipInstead !== null);
  return (
    <Page
      title={waits && o.gift ? `Where ${w.friendOf(o.gift)} lives` : "Change this order"}
      sub={o.changeUntil ? `Until ${w.dayAndTime(o.changeUntil, zoneOf(o), today)}` : undefined}
      home={paths.order(o.number)}
      footer={
        <>
          <Wrong>{wrong?.trim()}</Wrong>
          <Button onPress={save} busy={busy} off={!shipsHere && !name.trim()}>
            {o.get === "pickup" && get === "shipping" ? "Continue" : "Save"}
          </Button>
        </>
      }
    >
      {o.items[0] ? (
        <CoffeeLine
          look={o.items[0].look}
          title={coffeesOf(o.items)}
          sub={`${w.shortShop(o.shop.name)}${o.roastOn ? `, roasts ${w.day(o.roastOn, today)}` : ""}`}
        />
      ) : null}
      <Rows>
        {o.items
          .filter((i) => !i.isSetAside)
          .map((i) => (
            <Row
              key={i.id}
              title={o.items.length > 1 ? `Grind of ${w.whichOne(i, o.items)}` : "Grind"}
              end={w.sentence(w.grind(grinds[i.id] ?? i.grind))}
              choices={i.grinds.map((g) => ({
                name: w.sentence(w.grind(g)),
                on: (grinds[i.id] ?? i.grind) === g,
                run: () => setGrinds((all) => ({ ...all, [i.id]: g })),
              }))}
            />
          ))}
        {mayChooseHow ? (
          <Row
            title="How"
            end={get === "pickup" ? "Pick up" : "Ship"}
            choices={[
              { name: "Pick up", on: get === "pickup", icon: "shop", run: () => setGet("pickup") },
              {
                name: o.shipInstead ? `Ship it, ${w.usd(o.shipInstead.cents)}` : "Ship it",
                on: get === "shipping",
                icon: "truck",
                run: () => setGet("shipping"),
              },
            ]}
          />
        ) : null}
      </Rows>
      {shipsHere ? (
        address.fields
      ) : get === "pickup" && !nameStays ? (
        <Fields>
          <Field
            name="Name for pickup"
            maxLength={100}
            value={name}
            onChange={setName}
            autoComplete="name"
            textContentType="name"
          />
        </Fields>
      ) : null}
      <T k="small" tone="soft">
        {[
          aside.length > 0 ? w.staysAside(aside, nameStays ? name : null) : null,
          o.get === "pickup" && o.shipInstead
            ? `Shipping costs ${w.usd(o.shipInstead.cents)} more, and you pay it here.`
            : o.get === "shipping" && !o.gift
              ? `If you pick it up, the postage, ${w.usd(o.money.shippingCents)}, goes back to your card.`
              : null,
          `For another size or coffee, order it as a new one.${o.roastOn ? " It can go in the same roast." : ""}`,
        ]
          .filter(Boolean)
          .join(" ")}
      </T>
      {o.allowed.includes("cancel") ? (
        <Rows>
          <Row
            title="Cancel order"
            tone="danger"
            sub={o.replaces ? undefined : `You get ${w.usd(o.money.totalCents)} back`}
            to={paths.cancel(o.number)}
          />
        </Rows>
      ) : null}
    </Page>
  );
}
