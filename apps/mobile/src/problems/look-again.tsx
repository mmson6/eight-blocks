import { getReport, lookAgain } from "@eightblocks/contracts";
import { SECOND_LOOK_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { renewOrders, useOrder } from "../orders/use-order";
import { zoneOf } from "../orders/words";
import { paths } from "../paths";
import { Photos, usePhotos } from "./photos";

/** We said no, and they ask once more. The second answer is final. */
export function LookAgainScreen() {
  const { number = "", id = "" } = useLocalSearchParams<{ number: string; id: string }>();
  const router = useRouter();
  const o = useOrder(number).data;
  const page = useAsk(getReport, { params: { number, id } }, { when: id !== "" });
  const photos = usePhotos(`${number}/${id}/again`);
  const [note, setNote] = useState("");
  const { busy, wrong, run, say, clear } = usePress();
  const r = page.data;
  const said = r?.state.is === "said_no" ? r.state : null;
  if (r && !said?.mayAskAgain && !busy) return <Redirect href={paths.report(number, id)} />;
  const send = () => {
    if (note.trim().length < 3) {
      feel.no();
      return say("Please write what we should know. One sentence is enough.");
    }
    void run(
      async () => {
        await ask(lookAgain, {
          params: { number, id },
          body: { note: note.trim(), photos: photos.ids },
        });
        feel.done();
        router.dismissTo(paths.report(number, id));
        await Promise.all([renew(getReport), renewOrders()]);
      },
      (error) =>
        error.details.why === "told_again"
          ? "You have told us the same once more, and a person reads that one now."
          : null,
    );
  };
  return (
    <Page
      title="Ask us to look again"
      home={paths.report(number, id)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={send} busy={busy || photos.isSending}>
            Send
          </Button>
        </>
      }
    >
      <T k="body" tone="soft">
        A person reads all of it again, with what you add, and answers within {SECOND_LOOK_DAYS} working days.
        That answer is final.
      </T>
      <Loaded of={page}>
        {(report) => (
          <Rows>
            <Row
              title={`Our first answer${said?.at && o ? `, ${w.day(w.dayAt(said.at, zoneOf(o)), o.today)}` : ""}`}
              sub={
                report.answer ??
                (report.answers.before
                  ? `Taste is covered once per customer, and we refunded a taste report on ${w.day(report.answers.before, o?.today)}.`
                  : "What you told us did not fit our rules for a refund.")
              }
            />
          </Rows>
        )}
      </Loaded>
      <Fields note="Everything you told us before is with it already.">
        <Field
          name="Why should we change it?"
          value={note}
          onChange={(next) => {
            setNote(next);
            clear();
          }}
          placeholder="Why should we change it?"
          maxLength={2000}
          tall
        />
      </Fields>
      <Photos number={number} about={photos.about} title="A photo helps" />
    </Page>
  );
}
