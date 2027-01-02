"use client";

import {
  flipSwitch,
  type OurSwitchesPage,
  type SwitchName,
  setBanner,
  setOldestApp,
} from "@eightblocks/contracts";
import { Button, Field, Note, Row, Stack, TextLink, Toggle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";
import { AskWhy } from "../ask-why";

/** What happens while it is off. */
const OFF: Readonly<Record<SwitchName, string>> = {
  take_orders: "Off: the shop shows “closed for a moment”. Pickups go on.",
  take_payments: "Off: nobody can pay. Bags stay as they are.",
  send_payouts: "Off: money waits, nothing is lost.",
  send_messages: "Off: emails wait and go out later. Codes to sign in still leave.",
  first_order_discount: "Off: nobody gets it, whatever stands on the page of discounts.",
};

export function SwitchList({
  page: p,
  mayAll,
}: {
  readonly page: OurSwitchesPage;
  readonly mayAll: boolean;
}) {
  const router = useRouter();
  const [stops, setStops] = useState<SwitchName | null>(null);
  const { wrong, run } = useCall();
  const flip = (key: SwitchName, on: boolean) => {
    if (!on) return setStops(key);
    void run(
      async () => {
        await askApi(flipSwitch, { params: { key }, body: { on: true, because: null } });
        router.refresh();
      },
      (error) =>
        error.details.why === "books"
          ? "Our books and Stripe still differ. Explain it on the page about money first, and the payouts go on."
          : null,
    );
  };
  return (
    <Stack gap={24}>
      {p.booksDiffer > 0 ? (
        <Note kind="bad" live={false} title="Payments and our books differ">
          <span>
            {w.count(p.booksDiffer, "day")} without an explanation.{" "}
            <TextLink to={paths.admin("money")}>Look at the money</TextLink>
          </span>
        </Note>
      ) : null}
      <div className="stack lined-toggles">
        {p.switches.map((s) => (
          <Toggle
            key={s.key}
            label={w.SWITCHES[s.key]}
            sub={
              s.isOn || !s.off
                ? OFF[s.key]
                : `${[
                    `Off${s.off.at ? ` since ${w.latelyInText(s.off.at, p.timeZone, p.today)}` : ""}${s.off.by ? `, by ${s.off.by === "the books" ? "the books" : w.firstName(s.off.by)}` : ""}.`,
                    s.off.because ? `“${s.off.because}”` : "",
                    s.key === "send_messages" && p.emailsWait > 0
                      ? `${w.count(p.emailsWait, "email waits", "emails wait")}.`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}`
            }
            on={s.isOn}
            disabled={!mayAll}
            onChange={(on) => flip(s.key, on)}
          />
        ))}
        <Toggle
          label="Text messages"
          sub="Nothing sends them yet. The company has to be registered for it first."
          on={false}
          disabled
          onChange={() => undefined}
        />
      </div>
      <Wrong>{wrong}</Wrong>
      <Banner now={p.banner} mayAll={mayAll} />
      <OldestApp app="customer" label="Oldest app version that may order" now={p.oldestApp} mayAll={mayAll} />
      <OldestApp
        app="roaster"
        label="Oldest version of the app for roasteries"
        now={p.oldestRoasterApp}
        mayAll={mayAll}
      />
      {stops ? (
        <AskWhy
          title={`${w.SWITCHES[stops]}: off`}
          text={OFF[stops]}
          help="One line, for whoever finds it off tomorrow."
          button="Switch it off"
          danger
          onClose={() => setStops(null)}
          send={async (because) => {
            await askApi(flipSwitch, { params: { key: stops }, body: { on: false, because } });
            router.refresh();
          }}
        />
      ) : null}
    </Stack>
  );
}

function Banner({ now, mayAll }: { readonly now: string | null; readonly mayAll: boolean }) {
  const router = useRouter();
  const [words, setWords] = useState(now ?? "");
  const { busy, wrong, run } = useCall();
  const save = (text: string | null) =>
    void run(async () => {
      await askApi(setBanner, { body: { words: text } });
      if (!text) setWords("");
      router.refresh();
    });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save(words.trim() || null);
  };
  return (
    <form onSubmit={submit} noValidate>
      <Stack gap={12}>
        <Field
          label="Message on every page"
          placeholder="Pickups at Blue Door are delayed today"
          help={
            now
              ? "It stands at the top of every page right now."
              : "Optional. One line at the top of every page."
          }
          maxLength={160}
          disabled={!mayAll}
          value={words}
          onChange={(e) => setWords(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        {mayAll ? (
          <Row gap={10} wrap>
            <Button type="submit" look="second" small busy={busy} disabled={words.trim() === (now ?? "")}>
              {now ? "Save the message" : "Show the message"}
            </Button>
            {now ? (
              <Button look="second" small onClick={() => save(null)}>
                Take it down
              </Button>
            ) : null}
          </Row>
        ) : null}
      </Stack>
    </form>
  );
}

function OldestApp({
  app,
  label,
  now,
  mayAll,
}: {
  readonly app: "customer" | "roaster";
  readonly label: string;
  readonly now: string;
  readonly mayAll: boolean;
}) {
  const router = useRouter();
  const [version, setVersion] = useState(now);
  const { busy, wrong, run } = useCall();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(
      async () => {
        await askApi(setOldestApp, { body: { version: version.trim(), app } });
        router.refresh();
      },
      (error) => (error.code === "invalid_request" ? "A version like 1.0 or 1.4.2." : null),
    );
  };
  return (
    <form onSubmit={submit} noValidate>
      <Stack gap={12}>
        <div className="narrow-tool">
          <Field
            label={label}
            help={
              app === "customer"
                ? "Older ones are asked to update."
                : "Older ones are asked to update. Handing over, the names and the ring go on."
            }
            inputMode="decimal"
            disabled={!mayAll}
            value={version}
            onChange={(e) => setVersion(e.target.value)}
          />
        </div>
        <Wrong>{wrong}</Wrong>
        {mayAll ? (
          <div>
            <Button
              type="submit"
              look="second"
              small
              busy={busy}
              disabled={version.trim() === now}
              aria-label={`Save the version: ${label}`}
            >
              Save the version
            </Button>
          </div>
        ) : null}
      </Stack>
    </form>
  );
}
