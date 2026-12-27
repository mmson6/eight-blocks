"use client";

import { answerSuggestion, type OurSuggestion } from "@eightblocks/contracts";
import { Button, Inline, Muted, Note, Panel, Row, SmallTitle, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";
import { AskWhy } from "../ask-why";
import { listingPath } from "./path";

const SETTLED = "Somebody has answered it already.";

/** What somebody typed who did not find their roastery, and the two answers that need no new page. */
export function Suggested({ suggestion: s }: { readonly suggestion: OurSuggestion }) {
  const router = useRouter();
  const [saysNo, setSaysNo] = useState(false);
  const { busy, wrong, run } = useCall();
  const params = { id: s.id };
  const itIs = (slug: string) =>
    run(
      async () => {
        await askApi(answerSuggestion, { params, body: { is: slug } });
        router.push(listingPath(slug));
      },
      () => SETTLED,
    );
  if (!s.isOpen) {
    return (
      <Note kind="calm" title="This one is answered" live={false}>
        <Inline to={paths.admin("listings", { show: "suggested" })}>See what else is missing</Inline>
      </Note>
    );
  }
  return (
    <Panel>
      <Stack gap={12}>
        <SmallTitle as="h2">
          {s.person} did not find {s.name}
        </SmallTitle>
        <Text>{s.address}</Text>
        <Muted size={14}>
          {s.email}, {w.latelyInText(s.at, s.timeZone, s.today)}
        </Muted>
        {s.same.map((l) => (
          <Row key={l.slug} gap={12} wrap>
            <Text>
              Is it <Inline to={listingPath(l.slug)}>{l.name}</Inline>
              {l.address ? `, ${l.address}` : ""}?{l.status === "removed" ? " It asked not to be here." : ""}
            </Text>
            {l.status === "removed" ? null : (
              <Button small look="second" busy={busy} onClick={() => void itIs(l.slug)}>
                Yes, tell them
              </Button>
            )}
          </Row>
        ))}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button small look="second" onClick={() => setSaysNo(true)}>
            It does not belong here
          </Button>
        </Row>
      </Stack>
      {saysNo ? (
        <AskWhy
          title="It does not belong here"
          text={`${s.person} reads this in an email.`}
          label="What they read"
          help="For example that they roast at home, or that they only sell coffee of others."
          long
          button="Send the no"
          onClose={() => setSaysNo(false)}
          send={async (no) => {
            await askApi(answerSuggestion, { params, body: { no } });
            router.push(paths.admin("listings", { show: "suggested" }));
            router.refresh();
          }}
          says={() => SETTLED}
        />
      ) : null}
    </Panel>
  );
}
