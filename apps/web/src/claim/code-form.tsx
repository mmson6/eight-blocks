"use client";

import { type ApiError, typeClaimCode } from "@eightblocks/contracts";
import { CLAIM_CODE_MINUTES } from "@eightblocks/core/live";
import { Button, Facts, Field, Muted, P, Stack, Text, TextLink, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { paths } from "../paths";
import type { ClaimPage } from "../server/claim";
import { claimWords, useClaim } from "./use-claim";

const words = (error: ApiError): string | null => {
  const left = Number(error.details.left);
  if (error.code === "code_wrong")
    return `That is not right. You have ${left} more ${left === 1 ? "try" : "tries"}.`;
  if (error.code === "code_ended") return "This code has ended. Ask for a new one.";
  return claimWords(error);
};

/** The six numbers, from the inbox of the shop (Web 6.12) or from the voice on its phone (6.16). */
export function ClaimCode({
  claim: c,
  kind,
}: {
  readonly claim: ClaimPage;
  readonly kind: "email" | "phone";
}) {
  const { listing, ways, mine } = c;
  const [code, setCode] = useState("");
  const [said, setSaid] = useState("");
  const { busy, wrong, setWrong, run, follow, byEmail, byPhone } = useClaim(listing.slug);
  const id = mine?.id ?? "";
  const today = w.dayAt(c.now, c.timeZone);
  const later = mine?.callAt ? w.atMoment(mine.callAt, c.timeZone, today) : null;

  const confirm = (typed: string) => {
    const digits = typed.replace(/\D/g, "");
    if (digits.length !== 6) return setWrong("The code has 6 numbers.");
    void run(
      async () => follow(await askApi(typeClaimCode, { params: { id }, body: { code: digits } })),
      (error) => {
        setCode("");
        return words(error);
      },
    );
  };
  const again = () => {
    setSaid("");
    setCode("");
    void run(async () => {
      if (kind === "email") await byEmail(id);
      else await byPhone(id);
      setSaid(kind === "email" ? "A new code is on its way. Use the newest email." : "We are calling again.");
    }, words);
  };
  const other = <TextLink to={paths.claim(listing.slug, "other")}>Prove it another way</TextLink>;

  return (
    <form
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        confirm(code);
      }}
    >
      <Stack gap={[24, 36]}>
        <Stack gap={8}>
          <Muted>{listing.name}</Muted>
          <ToolTitle>
            {kind === "email" ? "Type the code" : later ? `We call ${later}` : "Your phone is ringing"}
          </ToolTitle>
          {kind === "email" ? (
            <P size={17}>
              We sent 6 numbers to <span className="t--break">{ways.email}</span>. They work for{" "}
              {CLAIM_CODE_MINUTES} minutes.
            </P>
          ) : (
            <P size={17}>
              {later
                ? `Then ${ways.phone ?? "your public number"} rings, and a voice reads six numbers. Type them here.`
                : `We are calling ${ways.phone ?? "your public number"}. A voice reads six numbers. Type them here.`}
            </P>
          )}
        </Stack>
        <Field
          label={kind === "email" ? "Code" : "The six numbers"}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          placeholder="000 000"
          className="code-field"
          value={code}
          wrong={wrong}
          onChange={(e) => {
            const typed = e.target.value.replace(/[^\d ]/g, "");
            setCode(typed);
            setWrong("");
            if (typed.replace(/\D/g, "").length === 6 && !busy) confirm(typed);
          }}
        />
        <Button type="submit" full="phone" busy={busy}>
          Confirm
        </Button>
        <div role="status">{said ? <Text size={15}>{said}</Text> : null}</div>
        {kind === "email" ? (
          <div className="row row--wrap" style={{ gap: "4px 24px" }}>
            <button type="button" className="link" onClick={again}>
              Send it again
            </button>
            {other}
          </div>
        ) : (
          <Facts
            rows={[
              [
                later ? "Somebody is there now?" : "Nobody picked up?",
                <button key="again" type="button" className="link" onClick={again}>
                  {later ? "Call now" : "Call again"}
                </button>,
              ],
              !later && ways.opensAt
                ? [
                    "Shop closed right now?",
                    <button
                      key="later"
                      type="button"
                      className="link"
                      onClick={() => void run(() => byPhone(id, ways.opensAt ?? undefined), words)}
                    >
                      Call me {w.atMoment(ways.opensAt, c.timeZone, today)}
                    </button>,
                  ]
                : null,
              ["That is an old number?", other],
            ]}
          />
        )}
      </Stack>
    </form>
  );
}
