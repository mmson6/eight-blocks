"use client";

import { decideOurClaim, decidePageChange, finishLetter, type OurListingPage } from "@eightblocks/contracts";
import { Button, Facts, Muted, Note, Row, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { AskWhy } from "../ask-why";

type Of<K extends "claims" | "changes" | "reports"> = OurListingPage[K][number];
type Clock = Pick<OurListingPage, "today" | "timeZone">;
const SETTLED = "Somebody has decided it already. Load the page again.";

/** What waits for one of us about this page: somebody says that it is theirs, wants another name, or found a mistake. */
export const ListingAsks = ({ page: p }: { readonly page: OurListingPage }) =>
  p.claims.length + p.changes.length + p.reports.length === 0 ? null : (
    <Stack gap={14}>
      {p.claims.map((c) => (
        <ClaimToCheck key={c.id} claim={c} clock={p} hasOwner={p.shop !== null} />
      ))}
      {p.changes.map((c) => (
        <ChangeToCheck key={c.id} change={c} clock={p} />
      ))}
      {p.reports.map((r) => (
        <WrongOnPage key={r.id} report={r} clock={p} />
      ))}
    </Stack>
  );

function ClaimToCheck({
  claim: c,
  clock,
  hasOwner,
}: {
  readonly claim: Of<"claims">;
  readonly clock: Clock;
  readonly hasOwner: boolean;
}) {
  const router = useRouter();
  const [saysNo, setSaysNo] = useState(false);
  const { busy, wrong, run } = useCall();
  const visit = c.visitAt ? w.dayAndTime(c.visitAt, clock.timeZone, clock.today) : null;
  const like = { ...c, visit };
  const yes = () =>
    run(
      async () => {
        await askApi(decideOurClaim, { params: { id: c.id }, body: { yes: true } });
        router.refresh();
      },
      () => SETTLED,
    );
  return (
    <Note kind={c.isOurs ? "look" : "info"} title={w.claimTitle(like)} live={false}>
      <Stack gap={12}>
        <Text>{w.claimSays(like)}</Text>
        <Muted size={14}>
          {c.email}, {w.latelyInText(c.startedAt, clock.timeZone, clock.today)}
        </Muted>
        {c.license ? (
          <a className="link" href={c.license.url} target="_blank" rel="noopener">
            Open the license
          </a>
        ) : null}
        {c.isOurs ? (
          <Row gap={10} wrap>
            <Button small busy={busy} onClick={() => void yes()}>
              {hasOwner ? "Yes, let them in" : "Yes, it is theirs"}
            </Button>
            <Button small look="second" onClick={() => setSaysNo(true)}>
              No
            </Button>
          </Row>
        ) : null}
        <Wrong>{wrong}</Wrong>
      </Stack>
      {saysNo ? (
        <AskWhy
          title={`No to ${c.person || "this person"}`}
          text="They read this in an email, and can try another way."
          label="What they read"
          help="Say what did not match. One or two sentences."
          long
          button="Send the no"
          onClose={() => setSaysNo(false)}
          send={async (note) => {
            await askApi(decideOurClaim, { params: { id: c.id }, body: { yes: false, note } });
            router.refresh();
          }}
          says={() => SETTLED}
        />
      ) : null}
    </Note>
  );
}

function ChangeToCheck({ change: c, clock }: { readonly change: Of<"changes">; readonly clock: Clock }) {
  const router = useRouter();
  const [saysNo, setSaysNo] = useState(false);
  const { busy, wrong, run } = useCall();
  const text = (value: string) => (c.field === "phone" && value ? w.phoneNumber(value) : value || "Nothing");
  const yes = () =>
    run(
      async () => {
        await askApi(decidePageChange, { params: { id: c.id }, body: { yes: true } });
        router.refresh();
      },
      (error) =>
        error.details.why === "tax_rate"
          ? "Nobody has looked up the sales tax of this town yet. Add the town first."
          : error.code === "changed_meanwhile"
            ? SETTLED
            : null,
    );
  return (
    <Note kind="look" title={w.pageChangeTitle(c.field, c.isLive)} live={false}>
      <Stack gap={12}>
        <Facts
          rows={[
            ["Before", text(c.before)],
            [c.isLive ? "Now" : "Wanted", text(c.after)],
            ["From", `${c.by ?? "The shop"}, ${w.latelyInText(c.at, clock.timeZone, clock.today)}`],
          ]}
        />
        <Muted size={14}>{w.CHANGE_HOW[c.field]}</Muted>
        <Row gap={10} wrap>
          <Button small busy={busy} onClick={() => void yes()}>
            {c.isLive ? "It is right" : "Yes, change it"}
          </Button>
          <Button small look="second" onClick={() => setSaysNo(true)}>
            {c.isLive ? "Put the old one back" : "No"}
          </Button>
        </Row>
        <Wrong>{wrong}</Wrong>
      </Stack>
      {saysNo ? (
        <AskWhy
          title={c.isLive ? "Put the old one back" : "No to this change"}
          text="The owner reads this in an email."
          label="What they read"
          help="Say what did not match, and what you need."
          long
          button="Send the no"
          onClose={() => setSaysNo(false)}
          send={async (answer) => {
            await askApi(decidePageChange, { params: { id: c.id }, body: { yes: false, answer } });
            router.refresh();
          }}
          says={(error) => (error.code === "changed_meanwhile" ? SETTLED : null)}
        />
      ) : null}
    </Note>
  );
}

function WrongOnPage({ report: r, clock }: { readonly report: Of<"reports">; readonly clock: Clock }) {
  const router = useRouter();
  const [answers, setAnswers] = useState(false);
  const { busy, wrong, run } = useCall();
  const wantsItGone = r.kind === "remove_my_page";
  const finish = async (outcome: string, answer: string | null) => {
    await askApi(finishLetter, {
      params: { kind: "listing", id: r.id },
      body: { outcome, ...(answer ? { answer } : {}) },
    });
    router.refresh();
  };
  return (
    <Note
      kind={wantsItGone ? "bad" : "look"}
      title={
        wantsItGone ? "Somebody asks for this page to go" : (w.PAGE_REPORTS[r.kind] ?? "Something is wrong")
      }
      live={false}
    >
      <Stack gap={12}>
        {r.body ? <Text className="letter-text">“{r.body}”</Text> : null}
        <Muted size={14}>
          {r.email ?? "No email"}, {w.latelyInText(r.at, clock.timeZone, clock.today)}
        </Muted>
        <Text>
          {wantsItGone
            ? "Take it down today, below. Then find out whether it was theirs to ask."
            : `Compare it with their website, change it below, and save.${r.email ? " Then press “It is right now”, and they read it in an email." : ""}`}
        </Text>
        <Row gap={10} wrap>
          {wantsItGone ? null : (
            <Button
              small
              busy={busy}
              onClick={() =>
                void run(
                  async () => finish("fixed", null),
                  () => SETTLED,
                )
              }
            >
              It is right now
            </Button>
          )}
          {r.email ? (
            <Button small look="second" onClick={() => setAnswers(true)}>
              {wantsItGone ? "Keep the page, and answer" : "Answer them too"}
            </Button>
          ) : wantsItGone ? (
            <Button
              small
              look="second"
              busy={busy}
              onClick={() =>
                void run(
                  async () => finish("kept", null),
                  () => SETTLED,
                )
              }
            >
              Keep the page
            </Button>
          ) : null}
        </Row>
        <Wrong>{wrong}</Wrong>
      </Stack>
      {answers ? (
        <AskWhy
          title="Answer them"
          text={`It goes to ${r.email} by email.`}
          label="What they read"
          help="One or two sentences."
          long
          button="Send, and close it"
          onClose={() => setAnswers(false)}
          send={(answer) => finish(wantsItGone ? "kept" : "fixed", answer)}
          says={() => SETTLED}
        />
      ) : null}
    </Note>
  );
}
