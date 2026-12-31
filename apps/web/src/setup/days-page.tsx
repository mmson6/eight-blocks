"use client";

import {
  type AnswerOf,
  deleteDaysOff,
  type getRoastDays,
  type OtherDay,
  resumeShop,
  type Work,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Icon,
  Line,
  Lined,
  Lines,
  Muted,
  Note,
  Row,
  Rule,
  SmallTitle,
  Split,
  Stack,
  State,
  Table,
  Text,
  Toggle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { WhatCustomersSee } from "./day-form";
import { closesWords, DAY_NAMES, pickupWords, WEEK } from "./day-words";

type Days = AnswerOf<typeof getRoastDays>;

/** "Guji", "Marcala": the word by which they call it in the shop. */
const shortNames = (coffees: readonly { readonly name: string }[]): string => {
  const names = coffees.map((c) => c.name);
  return names.length > 4 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ");
};

/** The week of the shop (Web 8.6). */
export function RoastDays({
  work,
  days: d,
  others,
  offPage,
  onSale,
}: {
  readonly work: Work;
  readonly days: Days;
  /** Single days with other hours, from today on. Null: nobody can have a bag there yet. */
  readonly others: readonly OtherDay[] | null;
  /** Coffees that lost their last roast day a moment ago. */
  readonly offPage: readonly string[];
  /** Coffees that waited for this day, before the shop opens. */
  readonly onSale: readonly string[];
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const { slug: shop, today, timeZone } = work;
  const on = (weekday: number) => d.days.find((x) => x.weekday === weekday);
  const limited = d.days.filter((x) => x.maxBags !== null);
  const next = d.days.flatMap((x) => (x.next ? [x.next.on] : [])).sort()[0];
  return (
    <Split
      width={340}
      gap={[28, 40]}
      side={
        <Stack gap={16}>
          {d.seen ? (
            <WhatCustomersSee
              title="What customers see today"
              on={d.seen.on}
              today={today}
              orderBy={w.dayAndTime(d.seen.orderBy, timeZone, today)}
              pickupFrom={w.dayAndTime(d.seen.pickupFrom, timeZone, today)}
            />
          ) : null}
          {(work.status === "active" || work.status === "paused") && !work.leaving?.isOver ? (
            <Lined>
              <Stack gap={8}>
                <Toggle
                  label="Taking orders"
                  sub="Turn off to pause. Orders already in stay."
                  on={work.takesOrders}
                  disabled={busy || work.heldBecause !== null}
                  onChange={(yes) =>
                    yes
                      ? run(async () => {
                          await askApi(resumeShop, { params: { shop } });
                          router.refresh();
                        })
                      : router.push(paths.shop(shop, "pause"))
                  }
                />
                {limited.length > 0 ? (
                  <>
                    <Rule />
                    <Text strong size={15}>
                      Most bags for Eight Blocks
                    </Text>
                    <dl className="facts">
                      {limited.map((x) => (
                        <div key={x.id}>
                          <dt>{w.weekdayLong(x.weekday)}</dt>
                          <dd className="num">{x.maxBags}</dd>
                        </div>
                      ))}
                    </dl>
                    <Muted as="p" size={14}>
                      When a roast is full, new orders go to the next one. To change it, edit the day.
                    </Muted>
                  </>
                ) : null}
              </Stack>
            </Lined>
          ) : null}
          <ButtonLink look="second" small full to={paths.shop(shop, "days/extra")}>
            <Icon name="plus" size={18} />
            One extra roast
          </ButtonLink>
          {next && !work.weType ? (
            <ButtonLink look="second" small full to={paths.shop(shop, `roasts/${next}/move`)}>
              Move a whole roast
            </ButtonLink>
          ) : null}
          {work.weType ? null : (
            <ButtonLink look="second" small full to={paths.shop(shop, "machine")}>
              Your roaster
            </ButtonLink>
          )}
        </Stack>
      }
    >
      <Stack gap={[28, 36]}>
        {onSale.length > 0 ? (
          <Note
            title={`${w.list(onSale)} ${onSale.length === 1 ? "is" : "are"} on sale from the day you open`}
          />
        ) : null}
        {offPage.length > 0 ? (
          <Note
            kind="look"
            title={`${w.list(offPage)} ${offPage.length === 1 ? "has" : "have"} no roast day now`}
          >
            So {offPage.length === 1 ? "it is" : "they are"} off your page. Give{" "}
            {offPage.length === 1 ? "it" : "them"} another day, and{" "}
            {offPage.length === 1 ? "it comes" : "they come"} back.
          </Note>
        ) : null}
        <Table
          caption="Your week"
          columns={[
            { name: "Day" },
            { name: <span className="sr-only">Roasts</span> },
            { name: "Orders close" },
            { name: "Pickup starts" },
            { name: "Coffees" },
            { name: <span className="sr-only">Change it</span> },
          ]}
          rows={WEEK.map((weekday) => {
            const day = on(weekday);
            const name = w.weekdayLong(weekday);
            const edit = (
              <ButtonLink
                key="edit"
                look="second"
                small
                label={`${day ? "Edit" : "Add"} ${name}`}
                to={paths.shop(shop, `days/${DAY_NAMES[weekday]}`)}
              >
                {day ? "Edit" : "Add"}
              </ButtonLink>
            );
            return {
              key: name,
              phone: {
                title: name,
                sub: day
                  ? `Orders close ${closesWords(day)}, pickup ${pickupWords(day)}. ${shortNames(day.coffees)}`
                  : "No roast",
                action: edit,
              },
              cells: [
                name,
                day ? (
                  <State key="roasts" tone="good">
                    {day.everyWeeks === 2 ? "Every other week" : "Roasts"}
                  </State>
                ) : (
                  <State key="no">No roast</State>
                ),
                day ? (
                  <Text key="closes" nowrap>
                    {closesWords(day)}
                  </Text>
                ) : (
                  ""
                ),
                day ? (
                  <Text key="pickup" nowrap>
                    {pickupWords(day)}
                  </Text>
                ) : (
                  ""
                ),
                day ? shortNames(day.coffees) || "None yet" : "",
                edit,
              ],
            };
          })}
        />
        {d.extras.length > 0 ? (
          <Stack gap={8} as="section">
            <SmallTitle as="h2">Extra roasts</SmallTitle>
            <Lines className="rows--lined" label="Extra roasts">
              {d.extras.map((x) => (
                <Line
                  key={x.id}
                  title={w.day(x.on, today)}
                  to={paths.shop(shop, `roasts/${x.on}`)}
                  sub={`Orders close ${w.dayAndTime(x.orderBy, timeZone, today)}, ${w.count(x.bags, "bag")} so far`}
                />
              ))}
            </Lines>
          </Stack>
        ) : null}
        <Stack gap={12} as="section">
          <Row between wrap gap={12}>
            <SmallTitle as="h2">Days off</SmallTitle>
            <ButtonLink look="second" small to={paths.shop(shop, "days/off")}>
              <Icon name="plus" size={18} />
              Add days off
            </ButtonLink>
          </Row>
          {d.daysOff.length === 0 ? (
            <Muted as="p">None planned. Customers never see a date on which you are closed.</Muted>
          ) : (
            <Lines className="rows--lined" label="Days off">
              {d.daysOff.map((o) => (
                <Line
                  key={o.id}
                  title={o.reason ?? "Closed"}
                  sub={`${w.daysInFull(o.from, o.until)}. ${
                    o.skipped.length === 0
                      ? "No roast is skipped."
                      : `The ${w.list(o.skipped.map((x) => w.day(x, today)))} ${o.skipped.length === 1 ? "roast is" : "roasts are"} skipped.`
                  }`}
                >
                  <Button
                    look="second"
                    small
                    busy={busy}
                    aria-label={`Remove ${o.reason ?? w.daysInFull(o.from, o.until)}`}
                    onClick={() =>
                      run(async () => {
                        await askApi(deleteDaysOff, { params: { shop, id: o.id } });
                        router.refresh();
                      })
                    }
                  >
                    Remove
                  </Button>
                </Line>
              ))}
            </Lines>
          )}
        </Stack>
        {others === null ? null : (
          <Stack gap={12} as="section">
            <Row between wrap gap={12}>
              <SmallTitle as="h2">Other hours on one day</SmallTitle>
              <ButtonLink look="second" small to={paths.shop(shop, "days/other")}>
                <Icon name="plus" size={18} />
                Add a day
              </ButtonLink>
            </Row>
            {others.length === 0 ? (
              <Muted as="p">
                Closing at noon on December 24? Everybody with a bag here hears it from us.
              </Muted>
            ) : (
              <Lines className="rows--lined" label="Other hours on one day">
                {others.map((o) => (
                  <Line key={o.day} title={w.day(o.day, today)} sub={otherWords(o)}>
                    <ButtonLink
                      look="second"
                      small
                      label={`Change ${w.day(o.day, today)}`}
                      to={paths.shop(shop, "days/other", { day: o.day })}
                    >
                      Change
                    </ButtonLink>
                  </Line>
                ))}
              </Lines>
            )}
          </Stack>
        )}
        <Wrong>{wrong}</Wrong>
      </Stack>
    </Split>
  );
}

/** "Closes at 12:00 pm. The power is out." */
const otherWords = (o: OtherDay): string =>
  [
    o.isClosed
      ? "Closed"
      : [
          o.opens === null ? null : `opens at ${w.clock(o.opens)}`,
          o.closes === null ? null : `closes at ${w.clock(o.closes)}`,
        ]
          .filter(Boolean)
          .join(", "),
    o.note,
  ]
    .filter(Boolean)
    .map((part) => w.closeSentence(w.sentence(part ?? "")))
    .join(" ");
