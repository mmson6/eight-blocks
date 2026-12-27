"use client";

import { type AnswerOf, forgetCustomer, whatIsKnown } from "@eightblocks/contracts";
import { Button, Facts, Field, Muted, Row, Stack, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Person = NonNullable<AnswerOf<typeof whatIsKnown>["person"]>;

const orders = (p: Person): string =>
  p.firstOn && p.lastOn
    ? `${p.orders}, ${p.firstOn === p.lastOn ? `on ${w.dayWithYear(p.firstOn)}` : `from ${w.dayWithYear(p.firstOn)} to ${w.dayWithYear(p.lastOn)}`}`
    : "None";

/** A customer of the shop's own store asks what is known about them, or wants to be forgotten (Web 15.7). */
export function CustomerAsks({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [found, setFound] = useState<{ readonly email: string; readonly person: Person | null } | null>(null);
  const [forgotten, setForgotten] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const typed = email.trim();
  const look = () => {
    if (!/^\S+@\S+\.\S+$/.test(typed)) return setWrong("Type the email address of the customer.");
    void run(async () => {
      setForgotten(false);
      const { person } = await askApi(whatIsKnown, { params: { shop }, body: { email: typed } });
      setFound({ email: typed, person });
    });
  };
  const forget = (who: string) =>
    void run(async () => {
      await askApi(forgetCustomer, { params: { shop }, body: { email: who } });
      setFound(null);
      setForgotten(true);
      router.refresh();
    });
  const p = found?.person;
  return (
    <Stack gap={[12, 16]} as="section">
      <Stack gap={4}>
        <Title>A customer asks what you know about them</Title>
        <Muted size={16}>
          Everybody may ask, and may ask you to forget it. This is what came from your own store or register.
        </Muted>
      </Stack>
      <form
        className="stack"
        style={{ gap: 14, maxWidth: 560 }}
        onSubmit={(e) => {
          e.preventDefault();
          look();
        }}
      >
        <Field
          label="Their email address"
          type="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Row>
          <Button type="submit" look="second" busy={busy}>
            Look
          </Button>
        </Row>
      </form>
      {forgotten ? (
        <Text as="p" role="status">
          Forgotten. Your sums stay, and nobody can say any more whose they were.
        </Text>
      ) : null}
      {found && !p ? (
        <Text as="p" role="status">
          You know nothing about {found.email} from there. That is your answer.
        </Text>
      ) : null}
      {p ? (
        <Stack gap={14}>
          <Facts
            rows={[
              ["Email", p.email],
              ["Name", p.name ?? "None"],
              ["Orders", orders(p)],
              ["Together", w.usd(p.cents)],
              p.bought.length > 0 && ["Bought", p.bought.join(", ")],
            ]}
          />
          <Row gap={14} wrap>
            <Button look="danger" small busy={busy} onClick={() => forget(p.email)}>
              Forget this customer
            </Button>
            <Muted>Name and address go at once. Delete them in your store, too.</Muted>
          </Row>
        </Stack>
      ) : null}
    </Stack>
  );
}
