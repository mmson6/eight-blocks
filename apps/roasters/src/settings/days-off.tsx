import {
  addDaysOff,
  type DaysOff,
  deleteDaysOff,
  getRoastDays,
  listOtherDays,
  lookAtDaysOff,
  type OtherDay,
} from "@eightblocks/contracts";
import { plainDate } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Icon } from "@eightblocks/phone/kit/icon";
import { DayPick } from "@eightblocks/phone/kit/month";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND, Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Pane } from "../kit/pane";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { askPulse } from "../shop/pulse";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";

const FURTHEST = 365;
const LONGEST = 115;

const renewDays = () => Promise.all([renewWork(), renew(getRoastDays, listOtherDays, lookAtDaysOff)]);

/** Closed for some days, and what that touches (8.3). */
export function DaysOffPage() {
  const { shop, work } = useShop();
  const { c } = useLook();
  const { busy, wrong, run } = usePress();
  const [from, setFrom] = useTyped<string | null>("days-off/from", null);
  const [until, setUntil] = useTyped<string | null>("days-off/until", null);
  const [picks, setPicks] = useState<"from" | "until" | null>(null);
  const [reason, setReason] = useTyped("days-off/reason", "");
  const last = until ?? from;
  const look = useAsk(
    lookAtDaysOff,
    {
      params: { shop },
      query: { from: plainDate(from ?? work.today), until: plainDate(last ?? work.today) },
    },
    { fresh: 10, when: from !== null, last: true },
  );
  const touched = from ? look.data : undefined;
  const full = touched?.roasts.filter((r) => r.orders > 0) ?? [];
  const empty = touched?.roasts.filter((r) => r.orders === 0) ?? [];
  const save = () =>
    run(
      async () => {
        if (!from || !last) return;
        await ask(addDaysOff, {
          params: { shop },
          body: { from: plainDate(from), until: plainDate(last), reason: reason.trim() || null },
        });
        await Promise.all([renewDays(), askPulse(shop)]);
        feel.done();
        say(`Closed ${from === last ? "on" : "from"} ${w.daysInFull(from, last)}.`);
        setFrom(null);
        setUntil(null);
        setPicks(null);
        setReason("");
      },
      (error) =>
        error.details.why === "has_orders" ? "A roast on these days has orders. Move it first." : null,
    );
  const one = (which: "from" | "until", name: string, day: string | null) => (
    <Press
      feel="row"
      round={18}
      onPress={() => setPicks(picks === which ? null : which)}
      style={{ flex: 1, padding: 14, gap: 2, backgroundColor: picks === which ? c.fill : "transparent" }}
    >
      <T k="small" tone="soft">
        {name}
      </T>
      <T k="card">{day ? w.day(day) : "Choose"}</T>
    </Press>
  );
  return (
    <Pane
      title="Days off"
      home={paths.shop}
      leave="close"
      gap={14}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={!from || full.length > 0} onPress={() => void save()}>
            {from && last && last !== from ? "Close on these days" : "Close on this day"}
          </Button>
        </>
      }
    >
      <Rows inset={62}>
        <Row
          title="Other hours on one day"
          sub="Closed early, open late, or a note"
          picture={<Tile icon="clock" />}
          to={paths.otherHours()}
        />
      </Rows>
      <Box row gap={4} bg={c.card} round={CARD_ROUND} p={4}>
        {one("from", "First day", from)}
        <Icon name="next" size={18} color={c.faint} stroke={2.4} />
        {one("until", "Last day", last)}
      </Box>
      {picks ? (
        <Card>
          <DayPick
            key={picks}
            today={work.today}
            value={picks === "from" ? from : last}
            from={picks === "from" ? work.today : (from ?? work.today)}
            until={
              picks === "from" ? w.plusDays(work.today, FURTHEST) : w.plusDays(from ?? work.today, LONGEST)
            }
            what={picks === "from" ? "The first day off is" : "The last day off is"}
            onChange={(on) => {
              if (picks === "from") {
                setFrom(on);
                if (last && last < on) setUntil(null);
                setPicks("until");
              } else {
                if (!from) setFrom(on);
                setUntil(on);
                setPicks(null);
              }
            }}
          />
        </Card>
      ) : null}
      {touched ? (
        <Rows title="What changes" inset={62}>
          {full.map((r) => (
            <Row
              key={r.id}
              title={`${w.sentence(w.count(r.orders, "order"))} in the roast on ${w.day(r.on, work.today)}`}
              sub="Move this roast first. Each of them hears it once"
              picture={<Tile icon="flame" shade="amber" />}
              to={paths.moveRoast(r.on)}
            />
          ))}
          <Row
            title={
              touched.waiting === 0
                ? "No bag waits on these days"
                : `${w.sentence(w.count(touched.waiting, "bag"))} ${touched.waiting === 1 ? "waits" : "wait"} longer`
            }
            sub={
              touched.waiting === 0 ? undefined : "By as many days as you are closed. We tell each of them"
            }
            picture={<Tile icon="orders" />}
          />
          {full.length === 0 ? (
            <Row
              title={empty.length === 0 ? "No roast falls on them" : "No roast on these days"}
              sub={
                empty.length === 0
                  ? undefined
                  : `${w.list(empty.map((r) => w.day(r.on, work.today)))} ${empty.length === 1 ? "has" : "have"} no orders yet${touched.next ? `. The next one is on ${w.day(touched.next, work.today)}` : ""}`
              }
              picture={<Tile icon="flame" />}
            />
          ) : null}
        </Rows>
      ) : null}
      {from ? (
        <Fields>
          <Field
            name="Your customers see"
            value={reason}
            onChange={setReason}
            placeholder="Memorial Day weekend"
            maxLength={60}
            named
          />
        </Fields>
      ) : null}
      <Later />
    </Pane>
  );
}

/** What is said already, the next one first. */
function Later() {
  const { shop, work } = useShop();
  const { busy, wrong, run } = usePress();
  const [open, setOpen] = useState<string | null>(null);
  const days = useAsk(getRoastDays, { params: { shop } }, { keep: true, fresh: 60 }).data?.daysOff ?? [];
  const single = useAsk(listOtherDays, { params: { shop } }, { keep: true, fresh: 60 }).data ?? [];
  const all: readonly ({ readonly on: string } & ({ readonly off: DaysOff } | { readonly one: OtherDay }))[] =
    [
      ...days.filter((d) => d.until >= work.today).map((off) => ({ on: off.from as string, off })),
      ...single.map((one) => ({ on: one.day as string, one })),
    ].sort((a, b) => (a.on < b.on ? -1 : 1));
  if (all.length === 0) return null;
  const openAfterAll = (id: string) =>
    run(async () => {
      await ask(deleteDaysOff, { params: { shop, id } });
      await Promise.all([renewDays(), askPulse(shop)]);
      say("Open as usual.");
      setOpen(null);
    });
  return (
    <>
      <Rows title="Later">
        {all.map((x) =>
          "off" in x ? (
            <Unfold
              key={x.off.id}
              title={w.daysInFull(x.off.from, x.off.until)}
              sub={x.off.reason ?? undefined}
              isOpen={open === x.off.id}
              onPress={() => setOpen(open === x.off.id ? null : x.off.id)}
            >
              <Button kind="soft" small busy={busy} onPress={() => void openAfterAll(x.off.id)}>
                Open after all
              </Button>
            </Unfold>
          ) : (
            <Row
              key={x.one.day}
              title={w.dateName(x.one.day)}
              sub={x.one.note ?? undefined}
              end={hoursOf(x.one)}
              to={paths.otherHours(x.one.day)}
            />
          ),
        )}
      </Rows>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
const hoursOf = (d: OtherDay): string =>
  d.isClosed
    ? "Closed"
    : d.closes !== null && d.opens === null
      ? `Until ${w.clock(d.closes % 1440)}`
      : d.opens !== null && d.closes === null
        ? `From ${w.clock(d.opens)}`
        : d.opens !== null && d.closes !== null
          ? `${w.clock(d.opens)} to ${w.clock(d.closes % 1440)}`
          : "A note";
