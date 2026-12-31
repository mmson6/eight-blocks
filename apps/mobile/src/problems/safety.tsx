import type { Order } from "@eightblocks/contracts";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Linking } from "react-native";
import { paths } from "../paths";
import { Photos, usePhotos } from "./photos";
import { useReport } from "./use-report";

const POISON_CONTROL = "+18002221222";

/** Somebody may need a doctor. It stands on every page about it. */
export const CallForHelp = () => (
  <Rows>
    <Row
      icon="help"
      sign="red"
      title="Poison Control, day and night"
      sub="1-800-222-1222. In an emergency call 911"
      onPress={() => void Linking.openURL(`tel:${POISON_CONTROL}`)}
    />
  </Rows>
);

/** "Something nobody should drink" (App 5.41). Nothing about it waits. */
export function Safety({ order: o, item }: { readonly order: Order; readonly item: Order["items"][number] }) {
  const [ill, setIll] = useState<"yes" | "no" | null>(null);
  const [what, setWhat] = useState<"mold" | "thing" | null>(null);
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const [missing, setMissing] = useState<Readonly<Record<string, string>>>({});
  const photos = usePhotos(`${o.number}/${item.id}/safety`);
  const { busy, wrong, send } = useReport(o);
  const press = () => {
    const gaps: Record<string, string> = {};
    if (!ill) gaps.ill = "Please tell us whether somebody felt ill.";
    else if (ill === "no" && !what) gaps.what = "Please tap one of the two.";
    if (phone.replace(/\D/g, "").length < 10)
      gaps.phone = "Type a number with its area code, so we can call.";
    setMissing(gaps);
    if (Object.keys(gaps).length > 0) return feel.no();
    void send({
      kind: ill === "yes" ? "felt_ill" : what === "mold" ? "bad_smell_or_mold" : "foreign_object",
      item: item.id,
      wants: "refund",
      note,
      photos: photos.ids,
      phone,
      answers: { ill: ill ?? "no", ...(what ? { what } : {}) },
    });
  };
  const choose = (run: () => void) => () => {
    feel.tick();
    run();
    setMissing({});
  };
  return (
    <Page
      title="Please stop drinking it"
      sub={`${w.shortCoffee(item.name)}${item.roastedOn ? `, roasted ${w.day(item.roastedOn, o.today)}` : ""}`}
      home={paths.problem(o.number)}
      footer={
        <>
          <Wrong>{missing.ill ?? missing.what ?? wrong}</Wrong>
          <Button onPress={press} busy={busy}>
            Send now
          </Button>
        </>
      }
    >
      <T k="body" tone="soft">
        Close the bag and keep it. A person calls you today.
      </T>
      <Rows>
        <Row title="Somebody felt ill" on={ill === "yes"} onPress={choose(() => setIll("yes"))} />
        <Row title="Nobody felt ill" on={ill === "no"} onPress={choose(() => setIll("no"))} />
      </Rows>
      {ill === "no" ? (
        <Rows title="What is it?">
          <Row title="It smells of mold" on={what === "mold"} onPress={choose(() => setWhat("mold"))} />
          <Row title="Something is in it" on={what === "thing"} onPress={choose(() => setWhat("thing"))} />
        </Rows>
      ) : null}
      <Fields note="We use your number only for this call.">
        <Field
          name={ill === "yes" ? "What happened" : "You found"}
          value={note}
          onChange={setNote}
          maxLength={2000}
          placeholder={ill === "yes" ? "What happened?" : "What did you find?"}
        />
        <Field
          name="Your phone"
          maxLength={30}
          value={phone}
          onChange={(next) => {
            setPhone(next);
            setMissing({});
          }}
          inputMode="tel"
          autoComplete="tel"
          textContentType="telephoneNumber"
          wrong={missing.phone}
        />
      </Fields>
      <Photos number={o.number} about={photos.about} help="It helps, but do not wait for it" />
      <CallForHelp />
      <T k="note" tone="soft">
        We stop this batch at once and tell the roastery. You get your money back, whatever we find.
      </T>
    </Page>
  );
}
