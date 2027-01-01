"use client";

import { type AnswerOf, ApiError, startEmailsAgain, stopEmails } from "@eightblocks/contracts";
import { ASK_AFTER_DAYS } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Muted,
  P,
  Rule,
  SmallTitle,
  Stack,
  Text,
  Toggle,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { Fragment, useEffect, useRef, useState } from "react";
import { askApi, wentWrong } from "../browser/api";

type State = AnswerOf<typeof stopEmails>;
type Topic = State["topic"];

/** What stops, and why they went out. */
const WORDS: Readonly<Record<Topic, readonly [title: string, why: (shop: string | null) => string]>> = {
  roast_days: [
    "No more emails before a roast",
    (shop) => `because you follow ${shop ?? "a roaster"}. You still follow them.`,
  ],
  new_coffee: ["No more emails about new coffee", (shop) => `because you follow ${shop ?? "a roaster"}.`],
  openings: ["No more emails about openings", () => "because you wanted to hear about new roasters."],
  one_question: ["No more questions after a coffee", () => "because you bought a coffee for the first time."],
  tell_me_when: ["We forget that you asked", () => "because you pressed “Tell me”."],
  offers: ["No more emails about offers", () => "because you have an account."],
  listing_report: [
    "No more monthly reports",
    (shop) => `because this address is public for ${shop ?? "your shop"}.`,
  ],
  from_roaster: ["No more emails from this roaster", (shop) => `because you buy from ${shop ?? "them"}.`],
  points: ["No more emails about points", () => "because you have points with us. You keep them."],
  everything: ["No more emails from us", () => "because you have an account or asked for them."],
};
const OTHERS: Readonly<Partial<Record<Topic, readonly [string, string]>>> = {
  roast_days: ["Roast days", "Before a roaster you follow roasts"],
  new_coffee: ["New coffee", "When a roaster you follow adds one"],
  openings: ["Openings near you", "When a new roaster joins Eight Blocks"],
  one_question: ["One question", `${w.sentence(w.span(ASK_AFTER_DAYS))} after a coffee that is new to you`],
};

export function Stopped({ token }: { readonly token: string }) {
  const [state, setState] = useState<State | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<State>) => {
    setBusy(true);
    setProblem("");
    try {
      setState(await work());
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.code === "not_found"
          ? "This link is not complete. Please open it from the email once more."
          : wentWrong(error),
      );
    }
    setBusy(false);
  };
  const stop = (query: { all?: "1"; topic?: Topic } = {}) =>
    run(() => askApi(stopEmails, { params: { token }, query }));
  const again = (query: { topic?: Topic } = {}) =>
    run(() => askApi(startEmailsAgain, { params: { token }, query }));

  // Opening the page is the wish. A program that only reads the page does not run this, so it stops nothing.
  const done = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page opens
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void stop();
  }, []);

  if (!state) {
    return problem ? (
      <Text as="p" tone="error" role="alert">
        {problem}
      </Text>
    ) : (
      <Text as="p" role="status">
        One moment.
      </Text>
    );
  }
  const [title, why] = WORDS[state.topic];
  return (
    <>
      <Stack gap={10}>
        <ToolTitle>{state.stopped ? `Done. ${title}` : "All right. They come again"}</ToolTitle>
        <P size={17}>
          {state.stopped ? "They went" : "They go"} to {state.email}, {why(state.shop)}
        </P>
      </Stack>
      {state.stopped ? (
        <Button look="second" full busy={busy} onClick={() => void again()}>
          Send them again
        </Button>
      ) : (
        <Button look="second" full busy={busy} onClick={() => void stop()}>
          Stop them
        </Button>
      )}
      <Stack gap={4}>
        <SmallTitle as="h2">Stop more?</SmallTitle>
        <div>
          {state.others.map((o, i) => {
            const words = OTHERS[o.topic];
            return words ? (
              <Fragment key={o.topic}>
                {i > 0 ? <Rule /> : null}
                <Toggle
                  label={words[0]}
                  sub={words[1]}
                  on={o.on}
                  onChange={(on) => void (on ? again({ topic: o.topic }) : stop({ topic: o.topic }))}
                />
              </Fragment>
            ) : null;
          })}
        </div>
      </Stack>
      <Button look="second" full busy={busy} onClick={() => void stop({ all: "1" })}>
        Stop all of them
      </Button>
      {problem ? (
        <Text as="p" tone="error" role="alert">
          {problem}
        </Text>
      ) : null}
      <Muted as="p">
        News about something you ordered always comes: receipts, pickup, shipping, refunds.
      </Muted>
      <ButtonLink to="/" look="quiet" full>
        Go to the first page
      </ButtonLink>
    </>
  );
}
