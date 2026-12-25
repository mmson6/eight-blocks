"use client";

import { changeOrder, type Order } from "@hereabouts/contracts";
import { Button, ButtonLink, Choices, Field, Muted, Select, SmallTitle, Stack } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import {
  AddressFields,
  type AddressFieldsHandle,
  asInput,
  missingInAddress,
  type TypedAddress,
} from "../checkout/address-fields";
import { AddressNote, type Spelled } from "../checkout/address-note";
import { paths } from "../paths";
import { nameOf, Top } from "./top";

export const typedFrom = (a: NonNullable<Order["shipTo"]>): TypedAddress => ({ ...a, unit: a.unit ?? "" });

/** "Change your order", until the order-by time (Web 3.18). */
export function ChangeForm({ order: o }: { readonly order: Order }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const zone = o.shop.timeZone;
  const [grinds, setGrinds] = useState<Readonly<Record<string, string>>>(
    Object.fromEntries(o.items.map((i) => [i.id, i.grind])),
  );
  const [name, setName] = useState((o.get === "pickup" ? o.pickup?.name : o.shipTo?.recipient) ?? "");
  const [get, setGet] = useState<"pickup" | "shipping">(o.get);
  const [address, setAddress] = useState<TypedAddress | null>(o.shipTo && typedFrom(o.shipTo));
  const [missing, setMissing] = useState<Readonly<Record<string, string>>>({});
  const [unclear, setUnclear] = useState<{ says: string; spelled?: Spelled | undefined } | null>(null);
  const fields = useRef<AddressFieldsHandle>(null);

  const save = (over = false, use = address) => {
    const gaps: Record<string, string> = name.trim() ? {} : { name: "Type a name." };
    if (get === "shipping" && use) Object.assign(gaps, missingInAddress(use));
    setMissing(gaps);
    if (Object.keys(gaps).length > 0) return;
    setUnclear(null);
    const changed = Object.fromEntries(
      o.items.filter((i) => grinds[i.id] !== i.grind).map((i) => [i.id, grinds[i.id] ?? i.grind]),
    );
    const other =
      use &&
      o.shipTo &&
      JSON.stringify(asInput(use, name)) !== JSON.stringify(asInput(typedFrom(o.shipTo), o.shipTo.recipient));
    const body = {
      ...(Object.keys(changed).length > 0 ? { grinds: changed as Record<string, "drip"> } : {}),
      ...(o.get === "pickup" && name.trim() !== o.pickup?.name ? { name: name.trim() } : {}),
      ...(o.get === "shipping" && get === "pickup" ? { get: "pickup" as const, name: name.trim() } : {}),
      ...(get === "shipping" && use && other ? { address: { ...asInput(use, name), overruled: over } } : {}),
    };
    void run(
      async () => {
        if (Object.keys(body).length > 0) {
          await askApi(changeOrder, { params: { number: o.number }, body });
        }
        // Another way costs postage. That is paid on a page of its own.
        router.push(paths.order(o.number, o.get === "pickup" && get === "shipping" ? "ship" : ""));
        router.refresh();
      },
      (error) => {
        if (error.code === "address_unclear") {
          const d = error.details as { says?: string; spelled?: Spelled };
          setUnclear({ says: d.says ?? "unknown", spelled: d.spelled });
          return " ";
        }
        if (error.code === "does_not_ship_there")
          return "Our roasters do not ship there yet. Nothing was changed.";
        if (error.code === "too_late") return "The roaster is already at work on it. Nothing was changed.";
        return null;
      },
    );
  };

  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        save();
      }}
    >
      <Stack gap={[24, 36]}>
        <Top small={nameOf(o)} title="Change your order">
          {o.changeUntil
            ? `You can change it until ${w.dayAndTime(o.changeUntil, zone, o.today)}.`
            : "You can change it until it is set aside for you."}
        </Top>
        {unclear ? (
          <AddressNote
            says={unclear.says}
            spelled={unclear.spelled}
            onUse={() => save(true)}
            onTake={(s) => {
              const next = { ...s, unit: s.unit ?? "" };
              setAddress(next);
              save(false, next);
            }}
            onAddUnit={() => {
              setUnclear(null);
              fields.current?.focus("unit");
            }}
            onChange={() => {
              setUnclear(null);
              fields.current?.focus("street");
            }}
          />
        ) : null}
        <div className="two-fields">
          {o.items.map((i) => (
            <Select
              key={i.id}
              label={o.items.length > 1 ? `Grind of ${i.name}` : "Grind"}
              name={`grind-${i.id}`}
              value={grinds[i.id] ?? i.grind}
              options={i.grinds.map((g) => ({ value: g, label: w.sentence(w.grind(g)) }))}
              onChange={(e) => setGrinds((all) => ({ ...all, [i.id]: e.target.value }))}
            />
          ))}
          <Field
            label={get === "pickup" ? "Name for pickup" : "Name on the box"}
            name="name"
            autoComplete="name"
            value={name}
            wrong={missing.name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {o.get === "shipping" || o.shipInstead ? (
          <Choices
            name="get"
            legend="How do you get it?"
            value={get}
            onChange={setGet}
            options={[
              {
                value: "pickup" as const,
                title: "Pick up, free",
                detail:
                  o.get === "pickup"
                    ? o.pickupFrom
                      ? `From ${w.dayAndTime(o.pickupFrom, zone, o.today)}`
                      : "We email you when it is ready"
                    : `At ${o.shop.name}. The postage, ${w.usd(o.money.shippingCents)}, goes back to your card`,
              },
              {
                value: "shipping" as const,
                title:
                  o.get === "shipping"
                    ? "Ship it"
                    : `Ship it, ${o.shipInstead ? w.usd(o.shipInstead.cents) : ""}`,
                detail:
                  o.get === "shipping"
                    ? o.arrives
                      ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}`
                      : ""
                    : `${o.shipInstead?.arrives ? `Arrives ${w.days(o.shipInstead.arrives.from, o.shipInstead.arrives.until)}. ` : ""}Next you give the address and pay the postage`,
              },
            ].filter((x) => x.value === o.get || x.value === "shipping" || o.allowed.includes("change"))}
          />
        ) : null}
        {get === "shipping" && address ? (
          <Stack gap={12} as="section">
            <SmallTitle as="h2">Ship to</SmallTitle>
            <AddressFields ref={fields} value={address} wrong={missing} onChange={setAddress} />
          </Stack>
        ) : null}
        <Stack gap={12}>
          <Wrong>{wrong.trim()}</Wrong>
          <div className="row row--wrap" style={{ gap: 12 }}>
            <Button type="submit" busy={busy} full="phone">
              {o.get === "pickup" && get === "shipping" ? "Continue" : "Save"}
            </Button>
            {o.allowed.includes("cancel") ? (
              <ButtonLink to={paths.order(o.number, "", { cancel: "1" })} look="second" full="phone">
                Cancel the order instead
              </ButtonLink>
            ) : null}
          </div>
        </Stack>
        <Muted as="p">
          For another size or coffee, place a new order.{o.roastOn ? " It can go in the same roast." : ""}
        </Muted>
      </Stack>
    </form>
  );
}
