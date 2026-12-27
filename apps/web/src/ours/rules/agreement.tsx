"use client";

import {
  addAgreement,
  type OurFeesPage,
  pathOf,
  sendAgreementText,
  takeAgreementBack,
} from "@eightblocks/contracts";
import {
  Button,
  Facts,
  Field,
  Icon,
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
import { sendFile } from "../../browser/files";
import { useCall, Wrong } from "../../browser/use-call";
import { AskWhy } from "../ask-why";

/** Which version counts, who has signed it, and a new one (Web 10.13, 6.7). */
export function AgreementPanel({
  page: p,
  mayAll,
}: {
  readonly page: OurFeesPage;
  readonly mayAll: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"new" | "back" | null>(null);
  const { agreement: a } = p;
  return (
    <Panel>
      <Stack gap={12}>
        <SmallTitle as="h2">The agreement</SmallTitle>
        {a ? (
          <>
            <Facts
              rows={[
                [
                  a.isComing ? "New version from" : "Version",
                  <a key="v" className="inline" href={a.url} target="_blank" rel="noopener">
                    {w.monthDayYear(a.startsOn)}
                  </a>,
                ],
                a.isComing && a.before !== null && ["Until then", w.monthDayYear(a.before.startsOn)],
                ["Signed by", `${a.signed} of ${w.count(a.shops, "shop")}`],
                a.missing.length > 0 && ["Not yet", a.missing.map((s) => s.name).join(", ")],
              ]}
            />
            {a.isComing && a.changes.length > 0 ? (
              <ul className="plain-list">
                {a.changes.map((c) => (
                  <li key={c}>
                    <Text size={15}>{c}</Text>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <Text size={15}>Nobody can sign yet: the first text is missing.</Text>
        )}
        <Muted size={15}>
          {a
            ? "A new version needs its text, what is different in plain words, and a first day at least 30 days from now. Every shop reads it and signs again."
            : "The first version counts from the day you name. Put the text in that the lawyer has read."}
        </Muted>
        {mayAll ? (
          <Row gap={10} wrap>
            {a?.isComing ? (
              a.signed === 0 ? (
                <Button look="second" small onClick={() => setOpen("back")}>
                  Take it back
                </Button>
              ) : null
            ) : (
              <Button look="second" small onClick={() => setOpen("new")}>
                {a ? "New version" : "Add the first version"}
              </Button>
            )}
          </Row>
        ) : null}
      </Stack>
      {open === "new" ? <NewVersion page={p} onClose={() => setOpen(null)} /> : null}
      {open === "back" && a ? (
        <AskWhy
          title="Take the new version back"
          text="The one that every shop has signed goes on. They hear that nothing changes after all."
          button="Take it back"
          onClose={() => setOpen(null)}
          send={async (because) => {
            await askApi(takeAgreementBack, { params: { version: a.version }, body: { because } });
            router.refresh();
          }}
          says={(error) =>
            error.details.why === "signed" ? "Somebody has signed it by now, so it stays." : null
          }
        />
      ) : null}
    </Panel>
  );
}

function NewVersion({ page: p, onClose }: { readonly page: OurFeesPage; readonly onClose: () => void }) {
  const router = useRouter();
  const isFirst = p.agreement === null;
  const [file, setFile] = useState<File | null>(null);
  const [changes, setChanges] = useState("");
  const [on, setOn] = useState(isFirst ? p.today : p.firstDay);
  const { busy, wrong, setWrong, run } = useCall();
  const save = (event: FormEvent) => {
    event.preventDefault();
    const lines = changes
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!file) return setWrong("Choose the PDF with the full text.");
    if (!isFirst && lines.length === 0) return setWrong("Write what is different, one line for each change.");
    void run(
      async () => {
        const { key } = await sendFile<{ key: string }>(
          pathOf(sendAgreementText, {}),
          file,
          "application/pdf",
        );
        await askApi(addAgreement, { body: { startsOn: on, changes: lines, key } });
        onClose();
        router.refresh();
      },
      (error) =>
        error.details.why === "notice"
          ? `The first day can be ${w.day(String(error.details.firstDay), p.today)}, 30 days after our letters.`
          : error.details.field === "file"
            ? "This is no PDF. Save the text as a PDF first."
            : null,
    );
  };
  return (
    <Sheet title={isFirst ? "The first version" : "A new version"} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          <Row gap={12} wrap>
            <label className="btn btn--second btn--small">
              <Icon name="up" size={18} />
              {file ? "Choose another PDF" : "Choose the PDF"}
              <input
                type="file"
                accept="application/pdf"
                className="sr-only"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setWrong("");
                }}
              />
            </label>
            <div role="status">
              {file ? <Text className="t--break">{file.name}</Text> : <Muted>The full text</Muted>}
            </div>
          </Row>
          {isFirst ? null : (
            <TextArea
              label="What is different"
              rows={4}
              value={changes}
              onChange={(e) => setChanges(e.target.value)}
              help="One line for each change, in plain words. The shops read exactly this."
            />
          )}
          <div className="narrow-tool">
            <Field
              label="First day"
              type="date"
              {...(isFirst ? {} : { min: p.firstDay })}
              value={on}
              onChange={(e) => setOn(e.target.value)}
            />
          </div>
          {isFirst ? null : (
            <Text size={15}>
              Every shop gets a letter when you save. Whoever has not signed by that day takes no new orders
              until they do.
            </Text>
          )}
          <Wrong>{wrong}</Wrong>
          <div>
            <Button type="submit" busy={busy} full="phone">
              {isFirst ? "Save" : "Save and write to the shops"}
            </Button>
          </div>
        </Stack>
      </form>
    </Sheet>
  );
}
