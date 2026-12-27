"use client";

import { type OurProblem, settleDisagreement } from "@eightblocks/contracts";
import { Button, Choices, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** The shop does not agree. The customer keeps what they got. Only who pays can change. */
export function SettleBothSides({ problem: p }: { readonly problem: OurProblem }) {
  const router = useRouter();
  const shop = w.shortShop(p.shop.name);
  const [right, setRight] = useState<"yes" | "no" | null>(null);
  const [text, setText] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!right) return setWrong("Was the roastery right?");
    if (text.trim().length < 3) return setWrong(`Write what ${shop} reads.`);
    void run(
      async (key) => {
        await askApi(
          settleDisagreement,
          { params: { id: p.id }, body: { shopWasRight: right === "yes", text } },
          { key },
        );
        router.refresh();
      },
      (error) => (error.code === "changed_meanwhile" ? "It is settled already. Load the page again." : null),
    );
  };
  return (
    <form onSubmit={send} noValidate className="stack" style={{ gap: 20 }}>
      <Choices
        name="right"
        legend={`Is ${shop} right?`}
        value={right}
        onChange={setRight}
        options={[
          { value: "yes", title: "Yes, we pay", detail: "What it lost goes back with the next payout" },
          { value: "no", title: "No, it stays as it is", detail: "The roastery made the mistake" },
        ]}
      />
      <TextArea
        label={`What ${shop} reads`}
        help="One or two sentences. They get it by email."
        rows={4}
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <Button type="submit" busy={busy}>
          Send and close
        </Button>
      </div>
    </form>
  );
}
