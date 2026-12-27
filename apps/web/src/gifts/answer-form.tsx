"use client";

import { answerGift, type BagWish, type GiftPage } from "@eightblocks/contracts";
import { Button, Field, Muted, Select, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import {
  AddressFields,
  type AddressFieldsHandle,
  asInput,
  missingInAddress,
  noAddress,
  type TypedAddress,
} from "../checkout/address-fields";
import { AddressNote, type Spelled } from "../checkout/address-note";

/** Whoever gets the gift says where it goes and how it is ground (Web 12.12). Until orders close they can say it anew. */
export function AnswerForm({
  gift: g,
  token,
  onDone,
}: {
  readonly gift: GiftPage;
  readonly token: string;
  /** It was said before, and this form opened once more. */
  readonly onDone?: () => void;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [grind, setGrind] = useState(g.grind ?? g.coffee.grinds[0] ?? "whole_bean");
  const [name, setName] = useState(g.address?.recipient ?? g.to);
  const [address, setAddress] = useState<TypedAddress>(
    g.address ? { ...g.address, unit: g.address.unit ?? "" } : noAddress(g.shipsTo[0] ?? ""),
  );
  const [missing, setMissing] = useState<Readonly<Record<string, string>>>({});
  const [unclear, setUnclear] = useState<{ says: string; spelled?: Spelled | undefined } | null>(null);
  const fields = useRef<AddressFieldsHandle>(null);
  const from = g.from || "your friend";

  const send = (overruled = false, use = address) => {
    const gaps = { ...(name.trim() ? {} : { name: "Type your name." }), ...missingInAddress(use) };
    setMissing(gaps);
    const [gap] = Object.keys(gaps);
    if (gap) {
      document.querySelector<HTMLElement>(`[name="${gap}"]`)?.focus();
      return;
    }
    setUnclear(null);
    void run(
      async () => {
        await askApi(answerGift, {
          params: { token },
          body: {
            name: name.trim(),
            address: { ...asInput(use, name), overruled },
            grind: grind as BagWish["grind"],
          },
        });
        onDone?.();
        router.refresh();
        window.scrollTo({ top: 0 });
      },
      (error) => {
        if (error.code === "address_unclear") {
          const d = error.details as { says?: string; spelled?: Spelled };
          setUnclear({ says: d.says ?? "unknown", spelled: d.spelled });
          return " ";
        }
        if (error.code === "does_not_ship_there")
          return `${g.shop.name} ships within ${w.list(g.shipsTo.map(w.stateName))} only. Is there a door there that works for you? If not, tell ${from}, and they get their money back.`;
        if (error.code === "too_late") {
          router.refresh();
          return "This has changed in the meantime. Please look again.";
        }
        return null;
      },
    );
  };

  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        send();
      }}
    >
      <Stack gap={[18, 24]}>
        {unclear ? (
          <AddressNote
            says={unclear.says}
            spelled={unclear.spelled}
            onUse={() => send(true)}
            onTake={(s) => {
              const next = { ...s, unit: s.unit ?? "" };
              setAddress(next);
              send(false, next);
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
          <Select
            label="How do you make coffee?"
            name="grind"
            value={grind}
            options={g.coffee.grinds.map((x) => ({ value: x, label: w.howTheyBrew(x) }))}
            onChange={(e) => setGrind(e.target.value)}
          />
          <Field
            label="Name"
            name="name"
            autoComplete="name"
            maxLength={100}
            value={name}
            wrong={missing.name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <AddressFields ref={fields} value={address} wrong={missing} onChange={setAddress} />
        <Wrong>{wrong.trim()}</Wrong>
        <Button type="submit" full busy={busy}>
          Send it here
        </Button>
        <Muted size={14} as="p">
          {w.pleaseAnswer(g)} We use your address for this box only. {g.from || "Your friend"} does not see
          it.
        </Muted>
      </Stack>
    </form>
  );
}
