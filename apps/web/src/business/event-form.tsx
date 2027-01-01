"use client";

import { askForEvent, type EventLook, suggestForEvent } from "@eightblocks/contracts";
import { EVENT_NOTICE_DAYS, KNOWN_DAYS, STOP_LATE_DAYS } from "@eightblocks/core/live";
import {
  Button,
  Facts,
  Field,
  Grid,
  Muted,
  Note,
  OnComputer,
  OnPhone,
  Panel,
  Select,
  SmallTitle,
  Split,
  Stack,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

const WAIT_MS = 300;
const names = (lines: readonly { readonly name: string; readonly bags: number }[]): string =>
  w.sentence(
    w.list(lines.map((l) => `${l.bags === 1 ? "one bag" : `${w.numberWord(l.bags)} bags`} of ${l.name}`)),
  );

/** "Ask Blue Door" (Web 13.13): how much is enough, from which roast, and until when they have to know. */
export function EventForm({
  company,
  first,
  open,
}: {
  readonly company: string;
  readonly first: EventLook;
  readonly open: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [on, setOn] = useState("");
  const [people, setPeople] = useState("");
  const [shopId, setShopId] = useState(first.shopId ?? first.roasters[0]?.id ?? "");
  const [words, setWords] = useState("");
  const [look, setLook] = useState(first);
  const guests = /^\d{1,5}$/.test(people.trim()) ? Number(people) : null;
  const shop = look.roasters.find((r) => r.id === shopId);
  const wish = `${on} ${guests ?? ""} ${shopId}`;
  const asked = useRef(wish);
  useEffect(() => {
    if (asked.current === wish) return;
    const wait = setTimeout(() => {
      asked.current = wish;
      askApi(suggestForEvent, {
        params: { company },
        query: { shopId, ...(on ? { on } : {}), ...(guests ? { people: guests } : {}) },
      }).then(
        (next) => {
          if (asked.current === wish) setLook(next);
        },
        () => setWrong("We could not work it out. Change something and we try again."),
      );
    }, WAIT_MS);
    return () => clearTimeout(wait);
  }, [wish, on, guests, shopId, company, setWrong]);

  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (!on) return setWrong("When do you need it?");
    if (on <= look.today) return setWrong("Pick a day after today.");
    if (!guests) return setWrong("How many people come? A guess is fine.");
    if (!shop) return;
    void run(
      async (key) => {
        const { number } = await askApi(
          askForEvent,
          { params: { company }, body: { on, people: guests, shopId, words: words.trim() } },
          { key },
        );
        router.push(paths.business(company, `orders/${number}`));
      },
      (error) =>
        error.code === "too_late"
          ? `It is too late for this day. The roaster needs ${w.span(EVENT_NOTICE_DAYS)} before the roast. Pick another roaster, or a later day.`
          : error.code === "unpaid_bill"
            ? `An invoice is more than ${w.span(STOP_LATE_DAYS)} late. Pay it first.`
            : null,
    );
  };
  const { plan } = look;
  const knows = on !== "" && guests !== null;
  const name = shop ? w.shortShop(shop.name) : "them";
  const suggestion = (
    <Panel>
      <div aria-live="polite">
        <Stack gap={10}>
          <SmallTitle as="h2">
            {knows ? `We suggest ${w.inPounds(look.bags)}` : "How much is enough"}
          </SmallTitle>
          <Muted as="p">
            {knows && plan
              ? `Two 8 oz cups a person, with some left over. ${names(plan.lines)}.`
              : "Two 8 oz cups a person, with some left over. Say when it is and how many come, and we work it out."}
          </Muted>
          {knows && plan ? (
            <Facts
              rows={[
                ["Roast day", w.day(plan.roastOn, look.today)],
                [
                  plan.way === "delivery" ? "They bring it" : plan.way === "shipping" ? "It ships" : "Ready",
                  w.day(plan.goesOutOn, look.today),
                ],
                ["Ask by", w.day(plan.askBy, look.today)],
                [
                  "About",
                  `${w.usd(plan.coffeeCents + plan.taxCents)}${plan.taxCents > 0 ? ", with sales tax" : ""}`,
                ],
              ]}
            />
          ) : null}
          {knows ? <Muted size={14}>You pay after the roaster says yes.</Muted> : null}
        </Stack>
      </div>
    </Panel>
  );
  return (
    <Split width={320} gap={[0, 48]} side={<OnComputer>{suggestion}</OnComputer>}>
      <form noValidate onSubmit={ask}>
        <Stack gap={[18, 22]}>
          <Grid cols={[1, 3]} gap={14}>
            <Field
              label="When do you need it"
              name="on"
              type="date"
              min={look.today}
              value={on}
              onChange={(e) => {
                setOn(e.target.value);
                setWrong("");
              }}
            />
            <Field
              label="How many people"
              name="people"
              inputMode="numeric"
              maxLength={5}
              value={people}
              onChange={(e) => {
                setPeople(e.target.value);
                setWrong("");
              }}
            />
            <Select
              label="Roaster"
              name="roaster"
              value={shopId}
              onChange={(e) => setShopId(e.target.value)}
              options={look.roasters.map((r) => ({ value: r.id, label: r.name }))}
            />
          </Grid>
          {knows && plan?.isLate ? (
            <Note kind="look" title={`Too late for ${name}`}>
              <span>
                They would have to know by {w.day(plan.askBy, look.today)}, {w.span(EVENT_NOTICE_DAYS)} before
                the roast. Try another roaster.
              </span>
            </Note>
          ) : knows && !plan ? (
            <Note kind="look" title={look.askFrom ? "That is a while away" : "No roast fits"}>
              <span>
                {look.askFrom
                  ? `Roast days are known ${w.span(KNOWN_DAYS)} ahead. Ask ${name} from ${w.day(look.askFrom, look.today)} on.`
                  : `${name} has no roast that is ready before that day. Try another roaster, or a later day.`}
              </span>
            </Note>
          ) : null}
          {/* On a phone it stands where somebody reads it before they ask. */}
          <OnPhone>{suggestion}</OnPhone>
          <TextArea
            label="Tell them about it"
            name="words"
            optional
            rows={3}
            maxLength={1000}
            value={words}
            onChange={(e) => setWords(e.target.value)}
            help="What it is, how you brew, which coffees you like. They can change our suggestion."
          />
          <Wrong>{wrong}</Wrong>
          <div>
            <Button
              type="submit"
              busy={busy}
              full="phone"
              disabled={!open || (knows && (plan === null || plan.isLate))}
            >
              Ask {name}
            </Button>
          </div>
        </Stack>
      </form>
    </Split>
  );
}
