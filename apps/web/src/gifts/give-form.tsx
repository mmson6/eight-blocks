"use client";

import type { BagLine, GiftDays } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Field,
  Muted,
  Select,
  Stack,
  Text,
  TextArea,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import { giftTyped, keepGift } from "./typed";

const LONGEST_NOTE = 200;

/** "Send it as a gift" (Web 12.9). Paying is the next page, and there the giver types the address if they know it. */
export function GiveForm({
  line,
  days,
  perOrderCents,
}: {
  readonly line: BagLine;
  readonly days: GiftDays;
  /** The coffee and its box, before tax. */
  readonly perOrderCents: number;
}) {
  const router = useRouter();
  const [to, setTo] = useState("");
  const [how, setHow] = useState<"ask" | "know">("ask");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [on, setOn] = useState(days.days[0]?.on ?? "");
  const [grind, setGrind] = useState(line.grinds[0] ?? line.grind);
  const [wrong, setWrong] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);

  // Whoever comes back from paying finds what they typed.
  useEffect(() => {
    const before = giftTyped();
    if (!before) return;
    setTo(before.to);
    setHow(before.how);
    setEmail(before.email);
    setNote(before.note);
  }, []);

  const first = w.firstName(to);
  const them = first || "them";
  const go = (event: FormEvent) => {
    event.preventDefault();
    const missing: Record<string, string> = {};
    if (!to.trim()) missing.to = "Type the name of your friend.";
    if (how === "ask" && !/^\S+@\S+\.\S+$/.test(email.trim()))
      missing.email = "Type their email, like name@example.com.";
    if (note.trim().length > LONGEST_NOTE) missing.note = "That is too long for the card.";
    setWrong(missing);
    const [gap] = Object.keys(missing);
    if (gap) {
      document.querySelector<HTMLElement>(`[name="${gap}"]`)?.focus();
      return;
    }
    setBusy(true);
    keepGift({
      variantId: line.variantId,
      quantity: line.quantity,
      to: to.trim(),
      how,
      email: email.trim(),
      note: note.trim(),
    });
    router.push(
      paths.checkoutGift({
        variant: line.variantId,
        quantity: String(line.quantity),
        on,
        // The friend picks the grind. Until then the bag stays whole.
        ...(how === "know" ? { grind } : {}),
      }),
    );
  };

  return (
    <form noValidate onSubmit={go}>
      <Stack gap={18}>
        <ToolTitle>Send it as a gift</ToolTitle>
        <div className="row" style={{ gap: 14 }}>
          <CoffeePhoto photo={line.photo} name={line.name} className="mini-photo" />
          <Stack className="grow">
            <Text strong size={[17, 16]}>
              {line.name}
            </Text>
            <Muted size={[16, 15]}>
              {line.quantity > 1 ? `${w.count(line.quantity, "bag")} of ${line.size}` : line.size},{" "}
              {w.usd(line.priceCents * line.quantity)}
            </Muted>
          </Stack>
          <ButtonLink
            to={
              line.coffeeSlug
                ? paths.coffee(days.shop.market, days.shop.slug, line.coffeeSlug)
                : paths.roaster(days.shop.market, days.shop.slug)
            }
            look="second"
            small
            label="Change the coffee"
          >
            Change
          </ButtonLink>
        </div>
        <Field
          label="Their name"
          name="to"
          autoComplete="off"
          maxLength={100}
          value={to}
          wrong={wrong.to}
          onChange={(e) => setTo(e.target.value)}
        />
        <Choices
          name="how"
          legend="Where does it go?"
          value={how}
          onChange={setHow}
          options={[
            {
              value: "ask",
              title: `Let ${them} say`,
              detail: first
                ? `We write to ${first}, who picks the address and the grind`
                : "We write to them, and they pick the address and the grind",
            },
            { value: "know", title: "I know the address", detail: "You type it, and it can be a surprise" },
          ]}
        />
        {how === "ask" ? (
          <Field
            label="Their email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            maxLength={200}
            value={email}
            wrong={wrong.email}
            onChange={(e) => setEmail(e.target.value)}
          />
        ) : (
          <Select
            label="How do they make coffee?"
            name="grind"
            value={grind}
            options={line.grinds.map((g) => ({ value: g, label: w.howTheyBrew(g) }))}
            onChange={(e) => setGrind(e.target.value as typeof grind)}
          />
        )}
        <TextArea
          label="Your note"
          name="note"
          optional
          rows={3}
          maxLength={LONGEST_NOTE}
          value={note}
          wrong={wrong.note}
          help={`On a card in the box. ${note.length} of ${LONGEST_NOTE} letters.`}
          onChange={(e) => setNote(e.target.value)}
        />
        <Select
          label="Roast it on"
          name="on"
          value={on}
          options={days.days.map((d) => ({
            value: d.on,
            label: `${w.day(d.on, days.today)}${d.arrives ? `, arrives ${w.days(d.arrives.from, d.arrives.until)}` : ""}`,
          }))}
          onChange={(e) => setOn(e.target.value)}
        />
        <Muted size={14} as="p">
          No prices in the box.
          {how === "ask" ? ` ${w.withoutAnswer(first || "your friend")}` : " We do not write to them."}
        </Muted>
        <Button type="submit" full busy={busy}>
          Continue, {w.usd(perOrderCents)}
        </Button>
      </Stack>
    </form>
  );
}
