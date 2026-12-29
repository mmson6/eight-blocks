"use client";

import { type Place, savePlace } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Choices,
  Field,
  Grid,
  Lined,
  Muted,
  Note,
  Rule,
  Select,
  Sheet,
  Split,
  Stack,
  Table,
  Text,
  TextArea,
  Title,
  Toggle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsFrom, inField } from "../shelf/shelf-words";
import { timesOfDay, WEEK } from "./day-words";

type Hours = Place["hours"];

/**
 * Where and when people pick up, and whether boxes go out (Web 8.7). `free`: a page that takes no orders. It says only
 * where the shop is and when somebody is there.
 */
export function PlaceForm({
  shop,
  place: p,
  free = false,
  isPublic,
}: {
  readonly shop: string;
  readonly place: Place;
  readonly free?: boolean;
  /** false: nothing of this shop is public yet (Web 6.20). */
  readonly isPublic: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState({
    pickup: p.pickup,
    street: p.street ?? "",
    town: p.town ?? "",
    postalCode: p.postalCode ?? "",
    note: p.note ?? "",
    proof: p.proof,
    ringsHere: p.ringsHere,
    ships: p.ships,
    free: p.freeFromCents === null ? "" : inField(p.freeFromCents),
  });
  const [hours, setHours] = useState<Hours>(p.hours);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<"" | "now" | "waits">("");
  const { busy, wrong, setWrong, run } = useCall();
  const set = (some: Partial<typeof f>) => {
    setF({ ...f, ...some });
    setSaved("");
    setWrong("");
  };
  const typed = (key: "street" | "town" | "postalCode" | "note" | "free") => ({
    value: f[key],
    onChange: (e: { readonly target: { readonly value: string } }) => set({ [key]: e.target.value }),
  });
  const save = () => {
    const freeFrom = f.free.trim() === "" ? null : centsFrom(f.free);
    if (f.ships && f.free.trim() !== "" && (!freeFrom || freeFrom < 100)) {
      return setWrong("Write the sum like 50.00, or leave it empty.");
    }
    if (!/^\d{5}(-\d{4})?$/.test(f.postalCode.trim())) return setWrong("The ZIP code has five digits.");
    if (f.street.trim().length < 3 || f.town.trim().length < 2)
      return setWrong("Please write the whole address.");
    void run(
      async () => {
        const { waits } = await askApi(savePlace, {
          params: { shop },
          body: {
            street: f.street.trim(),
            town: f.town.trim(),
            postalCode: f.postalCode.trim(),
            hours,
            ...(free
              ? {}
              : {
                  pickup: f.pickup,
                  note: f.note.trim() || null,
                  proof: f.proof,
                  ringsHere: f.ringsHere,
                  ships: f.ships,
                  freeFromCents: f.ships ? freeFrom : null,
                }),
          },
        });
        setSaved(waits ? "waits" : "now");
        router.refresh();
      },
      (error) =>
        error.details.why === "one_way_at_least"
          ? "People need one way to get their coffee: pickup or shipping."
          : error.details.why === "none"
            ? "Pickup needs opening hours. Add them first."
            : null,
    );
  };
  return (
    <Split
      width={380}
      gap={[28, 48]}
      side={
        <Stack gap={12}>
          {free ? null : (
            <>
              <Title>Shipping</Title>
              <Lined>
                <Stack gap={8}>
                  <Toggle
                    label={`Ship within ${p.shipsTo.length > 0 ? w.list(p.shipsTo.map(w.stateName)) : w.stateName(p.region)}`}
                    sub="USPS, labels printed here"
                    on={f.ships}
                    onChange={(ships) => set({ ships })}
                  />
                  {f.ships ? (
                    <>
                      <Rule />
                      <Field
                        label="Free shipping over"
                        optional
                        inputMode="decimal"
                        placeholder="50.00"
                        help="Above this you pay the postage. Leave empty to never ship free."
                        {...typed("free")}
                      />
                    </>
                  ) : null}
                  <Muted as="p" size={14}>
                    Customers pay the carrier’s own rate. Nobody can add to it, us included.
                  </Muted>
                </Stack>
              </Lined>
            </>
          )}
          <Wrong>{wrong}</Wrong>
          <Button full busy={busy} onClick={save}>
            Save
          </Button>
          <Text as="p" tone="muted" align="center" role="status">
            {saved === "waits"
              ? "Saved. The new address shows after our look."
              : saved === "now"
                ? isPublic
                  ? "Saved. Your page has it now."
                  : "Saved. Nobody else sees it yet."
                : ""}
          </Text>
        </Stack>
      }
    >
      <Stack gap={[28, 36]}>
        <Stack gap={14} as="section">
          <Title>{free ? "Where people find you" : "Pickup"}</Title>
          {free ? null : (
            <Toggle
              label="Offer pickup"
              sub="Free for customers"
              on={f.pickup}
              onChange={(pickup) => set({ pickup })}
            />
          )}
          {p.addressWaits ? (
            <Note title="A new address waits for our look" live={false}>
              {p.addressWaits}. In the first week we check it, so nobody can send your customers somewhere
              else.
            </Note>
          ) : null}
          <Field
            label="Address"
            autoComplete="street-address"
            maxLength={120}
            help="One place for now. With several shops, take the one people pass most."
            {...typed("street")}
          />
          <Grid cols={2} gap={14}>
            <Field label="Town" maxLength={60} autoComplete="address-level2" {...typed("town")} />
            <Field
              label="ZIP code"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={10}
              {...typed("postalCode")}
            />
          </Grid>
          <Stack gap={10}>
            <Table
              caption="Opening hours"
              columns={[{ name: "Day" }, { name: "Hours" }]}
              rows={hoursInWords(hours).map(([days, text]) => ({ key: days, cells: [days, text] }))}
            />
            <div>
              <Button look="second" small onClick={() => setEditing(true)}>
                Change the hours
              </Button>
            </div>
          </Stack>
          {free ? null : (
            <TextArea
              label="What to tell people"
              help="Where they stand, and how they get in. They read it before they come, and at the counter."
              optional
              rows={2}
              maxLength={300}
              placeholder="At the end of the bar. No need to stand in line."
              {...typed("note")}
            />
          )}
          {free || !f.pickup ? null : (
            <Stack gap={10}>
              <Toggle
                label="“I am here” rings"
                sub="On a tablet of the shop, on the phones of your team, and on the page Today. Without it they say their name"
                on={f.ringsHere}
                onChange={(ringsHere) => set({ ringsHere })}
              />
              <div>
                <ButtonLink look="second" small to={paths.shop(shop, "pickup/sign")}>
                  Print a sign for this place
                </ButtonLink>
              </div>
            </Stack>
          )}
        </Stack>
        {free ? null : (
          <Choices
            name="proof"
            legend={<Title>How do you check a pickup?</Title>}
            value={f.proof}
            onChange={(proof) => set({ proof })}
            options={[
              {
                value: "name",
                title: "By name",
                detail: "They say their name, you tap Hand over. Fastest.",
              },
              {
                value: "code",
                title: "By code, every time",
                detail: "They show a code. Slower, and stronger proof if someone disputes a charge.",
              },
            ]}
          />
        )}
      </Stack>
      {editing ? (
        <HoursSheet
          hours={hours}
          onClose={() => setEditing(false)}
          onChange={(next) => {
            setHours(next);
            setSaved("");
            setEditing(false);
          }}
        />
      ) : null}
    </Split>
  );
}

/** "Wednesday to Sunday" and its hours, then the days on which it is closed. */
function hoursInWords(hours: Hours): (readonly [string, string])[] {
  const textOf = (day: number) =>
    hours
      .filter((h) => h.weekday === day)
      .sort((a, b) => a.opens - b.opens)
      .map((h) => `${w.clock(h.opens)} to ${w.clock(h.closes)}`)
      .join(" and ") || "Closed";
  const rows: { days: number[]; text: string }[] = [];
  for (const day of WEEK) {
    const text = textOf(day);
    const last = rows.at(-1);
    if (last && last.text === text) last.days.push(day);
    else rows.push({ days: [day], text });
  }
  const names = (days: readonly number[]) =>
    days.length > 2
      ? `${w.weekdayLong(days[0] ?? 0)} to ${w.weekdayLong(days.at(-1) ?? 0)}`
      : days.map(w.weekdayLong).join(", ");
  return rows.length === 1 && rows[0]
    ? [["Every day", rows[0].text]]
    : rows.map((r) => [names(r.days), r.text] as const);
}

interface Line {
  readonly weekday: number;
  readonly open: boolean;
  readonly from: number;
  readonly until: number;
  /** A second time on the same day, after a break. */
  readonly again: readonly [number, number] | null;
}

function HoursSheet({
  hours,
  onChange,
  onClose,
}: {
  readonly hours: Hours;
  readonly onChange: (hours: Hours) => void;
  readonly onClose: () => void;
}) {
  const usual = hours[0] ?? { opens: 8 * 60, closes: 15 * 60 };
  const [lines, setLines] = useState<readonly Line[]>(() =>
    WEEK.map((weekday) => {
      const [first, second] = hours.filter((h) => h.weekday === weekday).sort((a, b) => a.opens - b.opens);
      return {
        weekday,
        open: first !== undefined,
        from: first?.opens ?? usual.opens,
        until: first?.closes ?? usual.closes,
        again: second ? [second.opens, second.closes] : null,
      };
    }),
  );
  const [wrong, setWrong] = useState("");
  const set = (weekday: number, some: Partial<Line>) => {
    setLines(lines.map((l) => (l.weekday === weekday ? { ...l, ...some } : l)));
    setWrong("");
  };
  const done = () => {
    const next: Hours = [];
    for (const l of lines) {
      if (!l.open) continue;
      for (const [opens, closes] of [[l.from, l.until] as const, ...(l.again ? [l.again] : [])]) {
        if (closes <= opens) return setWrong(`Please check the times of ${w.weekdayLong(l.weekday)}.`);
        if (next.some((h) => h.weekday === l.weekday && opens < h.closes)) {
          return setWrong(`The two times of ${w.weekdayLong(l.weekday)} overlap.`);
        }
        next.push({ weekday: l.weekday, opens, closes });
      }
    }
    onChange(next);
  };
  const time = (label: string, value: number, onPick: (value: number) => void) => (
    <Select
      label={label}
      hideLabel
      value={String(value)}
      onChange={(e) => onPick(Number(e.target.value))}
      options={timesOfDay(value, 5 * 60, 23.5 * 60)}
    />
  );
  return (
    <Sheet title="Opening hours" onClose={onClose} width={560}>
      <Stack gap={18}>
        <ul className="hours-edit">
          {lines.map((l) => {
            const name = w.weekdayLong(l.weekday);
            const { again } = l;
            return (
              <li key={l.weekday}>
                <Check checked={l.open} onChange={(e) => set(l.weekday, { open: e.target.checked })}>
                  {name}
                </Check>
                {l.open ? (
                  <div>
                    <span className="hours-edit__pair">
                      {time(`${name}, from`, l.from, (from) => set(l.weekday, { from }))}
                      <span>to</span>
                      {time(`${name}, until`, l.until, (until) => set(l.weekday, { until }))}
                    </span>
                    {again ? (
                      <span className="hours-edit__pair">
                        {time(`${name}, again from`, again[0], (at) =>
                          set(l.weekday, { again: [at, again[1]] }),
                        )}
                        <span>to</span>
                        {time(`${name}, again until`, again[1], (at) =>
                          set(l.weekday, { again: [again[0], at] }),
                        )}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="link"
                      aria-label={again ? `No break on ${name}` : `Add a break on ${name}`}
                      onClick={() => set(l.weekday, { again: again ? null : [17 * 60, 19 * 60] })}
                    >
                      {again ? "No break" : "Add a break"}
                    </button>
                  </div>
                ) : (
                  <Muted>Closed</Muted>
                )}
              </li>
            );
          })}
        </ul>
        <Wrong>{wrong}</Wrong>
        <Button full onClick={done}>
          Use these hours
        </Button>
        <Muted as="p" size={14}>
          They count when you save the page. Pickup never starts on a day on which you are closed.
        </Muted>
      </Stack>
    </Sheet>
  );
}
