"use client";

import { announceTerms, type OurFeesPage, takeTermsBack } from "@eightblocks/contracts";
import {
  Button,
  Facts,
  Field,
  Muted,
  Panel,
  Row,
  Sheet,
  SmallTitle,
  Stack,
  Text,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { AskWhy } from "../ask-why";

/** The letter to everybody with an account, 30 days before our terms or our privacy page change (Web 11.9, 11.10). */
export function TermsPanel({ page: p, mayAll }: { readonly page: OurFeesPage; readonly mayAll: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<"new" | "back" | null>(null);
  const { terms: t } = p;
  return (
    <Panel>
      <Stack gap={12}>
        <SmallTitle as="h2">Terms and privacy</SmallTitle>
        <Facts
          rows={[
            ["Count since", w.monthDayYear(t.since ?? w.POLICIES_FROM)],
            t.coming !== null && ["They change on", w.monthDayYear(t.coming.on)],
            ["Who hears it first", w.count(t.accounts, "account")],
          ]}
        />
        {t.coming ? (
          <ul className="plain-list">
            {t.coming.changes.map((c) => (
              <li key={c}>
                <Text size={15}>{c}</Text>
              </li>
            ))}
          </ul>
        ) : null}
        <Muted size={15}>
          The texts come with a new version of the website. Everybody with an account hears what is different
          30 days before, and both pages say so until then.
        </Muted>
        {mayAll ? (
          <Row gap={10} wrap>
            {t.coming ? (
              <Button look="second" small onClick={() => setOpen("back")}>
                Take it back
              </Button>
            ) : (
              <Button look="second" small onClick={() => setOpen("new")}>
                Something changes
              </Button>
            )}
          </Row>
        ) : null}
      </Stack>
      {open === "new" ? <Announce page={p} onClose={() => setOpen(null)} /> : null}
      {open === "back" ? (
        <AskWhy
          title="Everything stays as it is"
          text="Whoever got our letter hears that nothing changes after all."
          button="Take it back"
          onClose={() => setOpen(null)}
          send={async (because) => {
            await askApi(takeTermsBack, { body: { because } });
            router.refresh();
          }}
          says={(error) => (error.code === "changed_meanwhile" ? "It has begun already." : null)}
        />
      ) : null}
    </Panel>
  );
}

function Announce({ page: p, onClose }: { readonly page: OurFeesPage; readonly onClose: () => void }) {
  const router = useRouter();
  const [changes, setChanges] = useState("");
  const [on, setOn] = useState(p.firstDay);
  const { busy, wrong, setWrong, run } = useCall();
  const save = (event: FormEvent) => {
    event.preventDefault();
    const lines = changes
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return setWrong("Write what is different, one line for each change.");
    void run(
      async () => {
        await askApi(announceTerms, { body: { startsOn: on, changes: lines } });
        onClose();
        router.refresh();
      },
      (error) =>
        error.details.why === "notice"
          ? `The first day can be ${w.day(String(error.details.firstDay), p.today)}, 30 days after our letters.`
          : error.details.why === "one_is_coming"
            ? "Another change is on its way already."
            : null,
    );
  };
  return (
    <Sheet title="Something changes" onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          <TextArea
            label="What is different"
            rows={4}
            value={changes}
            onChange={(e) => setChanges(e.target.value)}
            help="One line for each change, in plain words. Customers read exactly this."
          />
          <div className="narrow-tool">
            <Field
              label="First day"
              type="date"
              min={p.firstDay}
              value={on}
              onChange={(e) => setOn(e.target.value)}
            />
          </div>
          <Text size={15}>
            {w.count(p.terms.accounts, "letter leaves", "letters leave")} when you save. Orders from before
            keep the terms of their day.
          </Text>
          <Wrong>{wrong}</Wrong>
          <div>
            <Button type="submit" busy={busy} full="phone">
              Write to everybody
            </Button>
          </div>
        </Stack>
      </form>
    </Sheet>
  );
}
