"use client";

import { decideReport, type OurProblem } from "@eightblocks/contracts";
import { Button, Choices, Row, Segments, Stack, Text, TextArea, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Does = "refund" | "new_bag" | "answered" | "no";
type Pays = "roastery" | "platform";

/** "Rae reads this in the same email as the refund." */
const HELP: Readonly<Record<Does, (name: string) => string>> = {
  refund: (n) =>
    `${n} reads it in the email that says the money is on its way. Without it, the email gives the reason.`,
  new_bag: (n) => `${n} reads it in the email about the new bag.`,
  answered: (n) => `This is all ${n} gets, so say what you found.`,
  no: (n) => `A no needs a reason. ${n} can ask us once to look again.`,
};

/** What one of us can choose, and who pays for it (Web 10.6). */
export function Decide({ problem: p }: { readonly problem: OurProblem }) {
  const router = useRouter();
  const { could } = p;
  const name = w.firstName(p.customer.name) || "The customer";
  const shop = w.shortShop(p.shop.name);
  // The money is back already, so there is nothing to say yes or no to.
  const isGiven = could.givenCents > 0;
  const [does, setDoes] = useState<Does | null>(isGiven ? "answered" : null);
  const [pays, setPays] = useState<Pays>(could.pays);
  const [answer, setAnswer] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const paysWords = could.canBeShop ? null : `We pay. ${shop} is never charged for this`;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!does) return setWrong("Choose one first.");
    if ((does === "no" || does === "answered") && answer.trim().length < 3) {
      return setWrong(`Write what ${name} reads.`);
    }
    void run(
      async (key) => {
        await askApi(
          decideReport,
          { params: { id: p.id }, body: { does, pays, ...(answer.trim() ? { answer } : {}) } },
          { key },
        );
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile"
          ? "It is decided already. Load the page again."
          : error.details.why === "nothing_left"
            ? "All of this order went back already."
            : error.details.why === "given_already"
              ? "This has been paid already. Load the page again."
              : null,
    );
  };
  const givesSomething = does === "refund" || does === "new_bag";
  return (
    <form onSubmit={send} noValidate className="stack" style={{ gap: 22 }}>
      <Title>Decision</Title>
      {isGiven ? (
        <Text as="p">
          {w.usd(could.givenCents)} went back the minute {name} told us, so what is left is an answer.
        </Text>
      ) : (
        <Choices
          name="does"
          legend="Decision"
          hideLegend
          value={does}
          onChange={setDoes}
          options={[
            ...(could.refundCents === null
              ? []
              : [
                  {
                    value: "refund" as const,
                    title: `Refund ${w.usd(could.refundCents)}`,
                    detail: paysWords ?? "Back to the card",
                  },
                ]),
            ...(could.newBag
              ? [
                  {
                    value: "new_bag" as const,
                    title: "A new bag",
                    detail: newBagWords(could.newBag, p),
                  },
                ]
              : []),
            { value: "answered", title: "Only an answer", detail: "Nothing is given, and nobody was wrong" },
            { value: "no", title: "No", detail: "With a reason" },
          ]}
        />
      )}
      {givesSomething && could.canBeShop ? (
        <Stack gap={8}>
          <Text strong size={15}>
            Who pays
          </Text>
          <Segments
            label="Who pays"
            value={pays}
            onChange={setPays}
            options={[
              { value: "roastery", label: shop },
              { value: "platform", label: "We" },
            ]}
          />
        </Stack>
      ) : null}
      {does ? (
        <TextArea
          label={`What ${name} reads`}
          optional={givesSomething}
          help={HELP[does](name)}
          rows={5}
          maxLength={2000}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
        />
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button type="submit" busy={busy}>
          Send and close
        </Button>
      </Row>
    </form>
  );
}

function newBagWords(bag: NonNullable<OurProblem["could"]["newBag"]>, p: OurProblem): string {
  const roast = `From the roast on ${w.day(bag.roastOn, p.today)}`;
  if (bag.arrives) return `${roast}, arrives ${w.days(bag.arrives.from, bag.arrives.until)}`;
  return bag.pickupFrom ? `${roast}, ready ${w.dayAndTime(bag.pickupFrom, p.timeZone, p.today)}` : roast;
}
