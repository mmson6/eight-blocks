"use client";

import { boxClaimAnswered, boxClaimSent, type LostBoxes } from "@eightblocks/contracts";
import {
  Button,
  Choices,
  Facts,
  Field,
  Halves,
  Inline,
  Muted,
  P,
  Sheet,
  SmallTitle,
  Stack,
  Table,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsFrom } from "../shelf/shelf-words";
import { canBeSent, howItStands, whatHappened } from "./claims-title";

type Box = LostBoxes["boxes"][number];
/** Where the mail takes claims. */
const USPS = "https://www.usps.com/help/claims.htm";

/** Boxes the mail lost (Web 10.27). */
export function LostBoxesPage({ page: p }: { readonly page: LostBoxes }) {
  const [open, setOpen] = useState<string | null>(null);
  const chosen = p.boxes.find((b) => b.id === open);
  return (
    <Stack gap={[28, 44]}>
      {p.boxes.length === 0 ? (
        <Muted size={16}>The mail has lost nothing yet.</Muted>
      ) : (
        <Table
          caption="Lost and crushed boxes"
          columns={[
            { name: "Box", width: "14%" },
            { name: "Sent", width: "11%" },
            { name: "What happened", width: "27%" },
            { name: "Worth", width: "12%", right: true },
            { name: "Claim until", width: "19%" },
            { name: <span className="sr-only">Claim</span> },
          ]}
          rows={p.boxes.map((b) => {
            const now = canBeSent(b, p.today);
            const words = now ? "Send the claim" : "Open";
            const button = (
              <Button
                key="b"
                look={now ? "main" : "second"}
                small
                aria-label={`${words}: ${b.number}`}
                onClick={() => setOpen(b.id)}
              >
                {words}
              </Button>
            );
            return {
              key: b.id,
              cells: [
                <Inline key="n" to={paths.admin(`orders/${b.number}`)}>
                  {b.number}
                </Inline>,
                b.sentOn ? w.monthDay(b.sentOn) : "Unknown",
                whatHappened(b),
                w.usd(b.worthCents),
                howItStands(b, p),
                button,
              ],
              phone: {
                title: `${b.number}, ${w.usd(b.worthCents)}`,
                sub: `${whatHappened(b)}, ${howItStands(b, p)}`,
                action: button,
              },
            };
          })}
        />
      )}
      <Halves>
        <Stack gap={8} as="section">
          <SmallTitle as="h2">The dates USPS wants</SmallTitle>
          <Facts
            rows={[
              ["Search for a box", "From day 7"],
              ["Claim a lost box", "Day 15 to day 60"],
              ["Claim a damaged box", "At once, to day 60"],
              ["Their answer", "5 to 10 days, as a rule"],
              ["What they do not pay", "A box they marked delivered, or one that came back whole"],
            ]}
          />
        </Stack>
        <Stack gap={8} as="section">
          <SmallTitle as="h2">The customer never waits for this</SmallTitle>
          <P>
            They got their new bag or their money on the first day. This is only about getting ours back. Up
            to $100 is covered on every label.
          </P>
        </Stack>
      </Halves>
      {chosen ? <ClaimSheet key={chosen.id} box={chosen} page={p} onClose={() => setOpen(null)} /> : null}
    </Stack>
  );
}

function ClaimSheet({
  box: b,
  page: p,
  onClose,
}: {
  readonly box: Box;
  readonly page: LostBoxes;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [answer, setAnswer] = useState<"paid" | "refused" | null>(null);
  const [amount, setAmount] = useState((b.worthCents / 100).toFixed(2));
  const done = () => {
    onClose();
    router.refresh();
  };
  const sent = () =>
    run(
      async () => {
        await askApi(boxClaimSent, { params: { id: b.id } });
        done();
      },
      (error) => (error.details.why === "too_early" ? `They take it from ${w.monthDay(b.from)} on.` : null),
    );
  const save = (event: FormEvent) => {
    event.preventDefault();
    const cents = centsFrom(amount);
    if (!answer) return setWrong("What did they say?");
    if (answer === "paid" && !cents) return setWrong("Write the dollars like 47.50.");
    void run(async () => {
      await askApi(boxClaimAnswered, {
        params: { id: b.id },
        body: { paidCents: answer === "paid" ? cents : null },
      });
      done();
    });
  };
  return (
    <Sheet title={`The box of ${b.number}`} onClose={onClose}>
      <Stack gap={20}>
        <Facts
          sentences
          rows={[
            ["Tracking number", b.trackingNumber ?? "None"],
            ["Sent", b.sentOn ? w.day(b.sentOn, p.today) : "Never scanned"],
            ["To", b.proof.to],
            ["In it", b.proof.bags.join("; ")],
            ["The customer paid", w.usd(b.proof.paidCents)],
            ["Worth", w.usd(b.worthCents)],
            b.proof.photos.length > 0 && [
              "Photos",
              b.proof.photos.map((url, i) => (
                <span key={url}>
                  {i > 0 ? ", " : ""}
                  <a className="link" href={url} target="_blank" rel="noopener">
                    Photo {i + 1}
                  </a>
                </span>
              )),
            ],
          ]}
        />
        {b.answer ? <Muted size={16}>{howItStands(b, p)}.</Muted> : null}
        {b.claimed && !b.answer ? (
          <form onSubmit={save} noValidate className="stack" style={{ gap: 16 }}>
            <Choices
              name="answer"
              legend="What did USPS say?"
              value={answer}
              onChange={setAnswer}
              options={[
                { value: "paid", title: "They paid" },
                { value: "refused", title: "They said no" },
              ]}
            />
            {answer === "paid" ? (
              <Field
                label="How much"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            ) : null}
            <Wrong>{wrong}</Wrong>
            <div>
              <Button type="submit" busy={busy}>
                Save
              </Button>
            </div>
          </form>
        ) : null}
        {canBeSent(b, p.today) ? (
          <Stack gap={14}>
            <P>
              File it on{" "}
              <a className="link" href={USPS} target="_blank" rel="noreferrer">
                the page of USPS
              </a>{" "}
              with the lines above. Come back here when it is sent.
            </P>
            <Wrong>{wrong}</Wrong>
            <div>
              <Button busy={busy} onClick={() => void sent()}>
                I sent it
              </Button>
            </div>
          </Stack>
        ) : null}
        {!b.claimed && b.from > p.today ? (
          <Muted size={16}>USPS takes it from {w.day(b.from, p.today)} on.</Muted>
        ) : null}
      </Stack>
    </Sheet>
  );
}
