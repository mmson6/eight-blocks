import { joinWaitlist, listingSeen, type RoasterPage } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { type ReactNode, useEffect, useState } from "react";
import { Linking } from "react-native";
import { paths } from "../paths";
import { NearbyToday } from "../shop/nearby";
import { whereText } from "../shop/words";
import { openText } from "./words";

/** We count views and clicks, so a roaster can see that people look for it (Web 1.15). Nobody waits for that. */
const seen = (listing: string, kind: "view" | "outbound_click" | "directions_click"): void => {
  void ask(listingSeen, { params: { listing }, body: { kind } }).catch(() => undefined);
};

/** A roaster that is not here yet (App 3.24, 3.25): what everybody may know about it. */
export function Listing({
  roaster: r,
  share,
  onRefresh,
}: {
  readonly roaster: RoasterPage;
  readonly share: ReactNode;
  readonly onRefresh: () => Promise<unknown>;
}) {
  useEffect(() => seen(r.slug, "view"), [r.slug]);
  const open = openText(r);
  const { today } = r.market;
  return (
    <Page
      title={r.name}
      sub={[whereText(r.area?.name ?? r.town, r.miles), open].filter(Boolean).join(". ")}
      home={paths.roasters}
      right={share}
      onRefresh={onRefresh}
    >
      <TellMeOnce slug={r.slug} />
      <Rows
        note={
          r.confirmedOn
            ? `The owner keeps this page up to date. Last on ${w.day(r.confirmedOn, today)}.`
            : r.checkedOn
              ? `Public information, checked ${w.monthDay(r.checkedOn, today)}.`
              : "Public information."
        }
      >
        {r.week.length > 0 ? <Row title="Hours" sub={w.openingHours(r.week).join("\n")} /> : null}
        {r.prices ? (
          <Row title="A bag costs" end={`${w.price(r.prices.from)} to ${w.price(r.prices.until)}`} />
        ) : null}
        {r.street ? (
          <Row
            title={r.street}
            sub={[r.town, r.postalCode].filter(Boolean).join(", ")}
            onPress={() => seen(r.slug, "directions_click")}
            to={paths.directions(r.slug)}
          />
        ) : null}
        {r.website ? (
          <Row
            icon="out"
            sign="gray"
            title="Their website"
            leaves
            onPress={() => {
              seen(r.slug, "outbound_click");
              void Linking.openURL(r.website ?? "");
            }}
          />
        ) : null}
        {r.phone ? (
          <Row
            title="Phone"
            end={w.phoneNumber(r.phone)}
            onPress={() => void Linking.openURL(`tel:${r.phone}`)}
          />
        ) : null}
      </Rows>
      <NearbyToday not={r.slug} />
      <Rows>
        <Row title="Something is wrong here" to={paths.wrongListing(r.slug, r.name)} />
      </Rows>
    </Page>
  );
}

function TellMeOnce({ slug }: { readonly slug: string }) {
  const me = useMe();
  const [email, setEmail] = useState("");
  const [asks, setAsks] = useState(false);
  const [told, setTold] = useState(false);
  const { busy, wrong, run, say: sayWrong } = usePress();
  const tell = () => {
    if (!me && !asks) return setAsks(true);
    if (!me && !w.isEmail(email)) return sayWrong("Type your email, like name@example.com.");
    void run(async () => {
      await ask(joinWaitlist, {
        body: { about: "listing_opens", listing: slug, ...(me ? {} : { email: email.trim() }) },
      });
      feel.done();
      setTold(true);
      say("We will tell you once");
    });
  };
  if (told)
    return (
      <Card gap={12}>
        <T k="card">You are on the list</T>
        <T tone="soft">One notice, on the day they open. Then we forget you asked.</T>
      </Card>
    );
  return (
    <Card gap={12}>
      <T k="card">Not on Eight Blocks yet</T>
      <T tone="soft">We can tell you once, on the day they open here.</T>
      {asks ? (
        <Fields>
          <EmailField value={email} onChange={setEmail} autoFocus onSubmitEditing={tell} />
        </Fields>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Button icon="bell" onPress={tell} busy={busy}>
        Tell me
      </Button>
    </Card>
  );
}
