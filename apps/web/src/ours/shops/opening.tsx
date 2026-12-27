"use client";

import { answerShopOpening, type OurShopPage } from "@eightblocks/contracts";
import { Button, Muted, Row, Stack, TextArea, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";

/** "Yes, open on Apr 19", or what has to change first (Web 10.8). */
export function AnswerOpening({ page: p }: { readonly page: OurShopPage }) {
  const router = useRouter();
  const [change, setChange] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const owner = w.firstName(p.opening?.by ?? "") || "The owner";
  const isMissing = p.missing.length > 0;
  const send = (yes: boolean) => {
    if (yes && change.trim()) return setWrong("You wrote what has to change. Send that, or empty the field.");
    if (!yes && change.trim().length < 3)
      return setWrong(`Write what has to change. ${owner} reads exactly this.`);
    void run(
      async () => {
        await askApi(answerShopOpening, {
          params: { slug: p.slug },
          body: yes ? { yes: true } : { yes: false, change: change.trim() },
        });
        router.refresh();
      },
      (error) =>
        error.details.why === "missing" && Array.isArray(error.details.missing)
          ? `Still missing: ${w.missingInWords(error.details.missing.map(String))}.`
          : error.code === "too_late"
            ? "Somebody has answered already. Load the page again."
            : null,
    );
  };
  return (
    <Stack gap={18} as="section">
      <Title>Our answer</Title>
      <TextArea
        label="Does something have to change?"
        optional
        help={`${owner} reads exactly this`}
        rows={3}
        maxLength={2000}
        value={change}
        onChange={(e) => setChange(e.target.value)}
      />
      {isMissing ? <Muted as="p">Before we can say yes: {w.missingInWords(p.missing)}.</Muted> : null}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button busy={busy} disabled={isMissing} onClick={() => send(true)}>
          Approve and open {p.opening ? w.monthDay(p.opening.on) : ""}
        </Button>
        <Button look="second" onClick={() => send(false)}>
          Ask for a change
        </Button>
      </Row>
    </Stack>
  );
}
