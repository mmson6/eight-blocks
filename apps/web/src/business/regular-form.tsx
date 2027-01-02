"use client";

import {
  type BusinessRegularsPage,
  beginBusinessRegular,
  changeBusinessRegular,
  type PricedSheet,
  priceSheet,
  type RegularBusiness,
  setBusinessRegular,
} from "@eightblocks/contracts";
import { STOP_LATE_DAYS } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Line,
  Lines,
  Muted,
  OnComputer,
  OnPhone,
  Panel,
  Row,
  Segments,
  Select,
  Sheet,
  SmallTitle,
  Split,
  Stack,
  Stepper,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Weeks = "1" | "2" | "4";
const WAIT_MS = 250;

/** The same bags again and again: which, how often, and from which roast on (Web 13.12). */
export function RegularForm({
  company,
  roasters,
  regular: r,
  today,
}: {
  readonly company: string;
  readonly roasters: BusinessRegularsPage["roasters"];
  /** The one that is changed. */
  readonly regular: RegularBusiness | null;
  readonly today: string;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [shopId, setShopId] = useState(r?.shop.id ?? roasters[0]?.shop.id ?? "");
  const [bags, setBags] = useState<Readonly<Record<string, number>>>(
    Object.fromEntries((r?.lines ?? []).map((l) => [l.rowId, l.bags])),
  );
  const [weeks, setWeeks] = useState<Weeks>(r ? (String(r.everyWeeks) as Weeks) : "2");
  const [first, setFirst] = useState(r?.state.is === "next_is_planned" ? r.state.roastOn : "");
  const [each, setEach] = useState<PricedSheet | null>(null);
  const [stops, setStops] = useState(false);
  const back = paths.business(company, "regular");
  const coffees = roasters.find((x) => x.shop.id === shopId)?.coffees ?? [];
  const chosen = coffees.filter((c) => (bags[c.rowId] ?? 0) > 0);
  // It is in the order, and sold out this week. It stays in it, and comes again by itself.
  const away = (r?.lines ?? []).filter((l) => l.state.is === "sold_out");
  const lines = [...chosen, ...away.filter((l) => (bags[l.rowId] ?? 0) > 0)].map((c) => ({
    rowId: c.rowId,
    bags: bags[c.rowId] ?? 0,
  }));
  // Everything in it is roasted on the same day, so only days count that all of them have.
  const days = (chosen[0]?.roasts ?? [])
    .map((x) => x.on)
    .filter((on) => chosen.every((c) => c.roasts.some((x) => x.on === on)));
  const firstOn = days.includes(first) ? first : days[0];

  const wish = JSON.stringify(chosen.map((c) => ({ rowId: c.rowId, bags: bags[c.rowId] ?? 0 })));
  useEffect(() => {
    const now = JSON.parse(wish) as { rowId: string; bags: number }[];
    if (now.length === 0) return setEach(null);
    let isOld = false;
    const wait = setTimeout(() => {
      askApi(priceSheet, { params: { company }, body: { lines: now } }).then(
        (p) => isOld || setEach(p),
        // The price also stands in the email before each cutoff.
        () => isOld || setEach(null),
      );
    }, WAIT_MS);
    return () => {
      isOld = true;
      clearTimeout(wait);
    };
  }, [wish, company]);

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (chosen.length === 0)
      return setWrong(
        lines.length === 0
          ? "Pick at least one bag."
          : "What is left in it is sold out now. Pick another coffee, or pause it.",
      );
    if (!firstOn)
      return setWrong("These coffees are never roasted on the same day. Make two regular orders.");
    const body = { lines, everyWeeks: Number(weeks) as 1 | 2 | 4, firstOn };
    void run(
      async (key) => {
        if (r) await askApi(changeBusinessRegular, { params: { company, id: r.id }, body });
        else await askApi(beginBusinessRegular, { params: { company }, body: { ...body, shopId } }, { key });
        router.push(back);
        router.refresh();
      },
      (error) =>
        error.code === "roast_closed"
          ? "These coffees are never roasted on the same day. Make two regular orders."
          : error.code === "too_often"
            ? "Ten regular orders are the most. Change one of them instead."
            : error.code === "sold_out"
              ? "One of these coffees is not on the list anymore. Load the page again."
              : error.code === "unpaid_bill"
                ? `An invoice is more than ${w.span(STOP_LATE_DAYS)} late. Pay it first.`
                : null,
    );
  };
  const stop = () =>
    void run(async () => {
      if (!r) return;
      await askApi(setBusinessRegular, { params: { company, id: r.id }, body: { to: "stop" } });
      router.push(back);
      router.refresh();
    });
  const count = lines.reduce((n, l) => n + l.bags, 0);
  const summary = (
    <Panel>
      <Stack gap={8}>
        <SmallTitle as="h2">
          {count > 0 ? w.startAmount({ bags: count, everyWeeks: Number(weeks) }) : "Pick your bags"}
        </SmallTitle>
        <Muted as="p" size={15}>
          {each && count > 0
            ? `${w.usd(each.totalCents)} each time${each.taxCents > 0 ? ", with sales tax" : ""}, at today’s prices. `
            : ""}
          The day before orders close we email you what comes and what it costs. Until then you can change or
          skip it.
        </Muted>
      </Stack>
    </Panel>
  );
  return (
    <Split width={320} gap={[0, 56]} side={<OnComputer>{summary}</OnComputer>}>
      <form noValidate onSubmit={save}>
        <Stack gap={[24, 30]}>
          {r === null && roasters.length > 1 ? (
            <Select
              label="Roaster"
              name="roaster"
              value={shopId}
              onChange={(e) => {
                setShopId(e.target.value);
                setBags({});
                setWrong("");
              }}
              options={roasters.map((x) => ({ value: x.shop.id, label: x.shop.name }))}
            />
          ) : null}
          <Stack gap={8} as="section">
            <SmallTitle as="h2">Which coffees, in 5 lb bags</SmallTitle>
            <Lines label="Which coffees" className="rows--lined">
              {coffees.map((c) => (
                <Line
                  key={c.rowId}
                  title={c.name}
                  sub={`${w.price(c.priceCents)}${c.roasts[0] ? `, next roast ${w.day(c.roasts[0].on, today)}` : ""}`}
                >
                  <Stepper
                    label={c.name}
                    min={0}
                    max={200}
                    value={bags[c.rowId] ?? 0}
                    onChange={(n) => {
                      setBags({ ...bags, [c.rowId]: n });
                      setWrong("");
                    }}
                  />
                </Line>
              ))}
              {away.map((l) => (
                <Line key={l.rowId} title={l.name} sub="Sold out at the moment. It comes again by itself">
                  <Stepper
                    label={l.name}
                    min={0}
                    max={200}
                    value={bags[l.rowId] ?? 0}
                    onChange={(n) => {
                      setBags({ ...bags, [l.rowId]: n });
                      setWrong("");
                    }}
                  />
                </Line>
              ))}
            </Lines>
          </Stack>
          <Stack gap={8}>
            <SmallTitle as="h2">How often</SmallTitle>
            <Segments
              label="How often"
              value={weeks}
              onChange={setWeeks}
              options={[
                { value: "1", label: "Every week" },
                { value: "2", label: "Every 2 weeks" },
                { value: "4", label: "Every 4 weeks" },
              ]}
            />
          </Stack>
          {days.length > 0 ? (
            <Select
              label={r ? "Next roast" : "First roast"}
              name="first"
              value={firstOn ?? ""}
              onChange={(e) => setFirst(e.target.value)}
              options={days.map((on) => ({ value: on, label: w.day(on, today) }))}
              help="Its rhythm counts from this day."
            />
          ) : null}
          <OnPhone>{summary}</OnPhone>
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy}>
              {r ? "Save" : "Start it"}
            </Button>
            <ButtonLink look="second" to={back}>
              Cancel
            </ButtonLink>
            {r ? (
              <Button look="danger" onClick={() => setStops(true)}>
                Stop it
              </Button>
            ) : null}
          </Row>
        </Stack>
      </form>
      {stops && r ? (
        <Sheet title="Stop this regular order?" onClose={() => setStops(false)} width={460}>
          <Stack gap={16}>
            <Text as="p">
              {r.stillComes
                ? `The bags of ${w.day(r.stillComes, today)} still come, because orders for that roast have closed. After them nothing comes anymore.`
                : "Nothing comes anymore. You can start a new one any day."}
            </Text>
            <Wrong>{wrong}</Wrong>
            <Row gap={10} wrap>
              <Button busy={busy} onClick={stop}>
                Stop it
              </Button>
              <Button look="second" onClick={() => setStops(false)}>
                Keep it
              </Button>
            </Row>
          </Stack>
        </Sheet>
      ) : null}
    </Split>
  );
}
