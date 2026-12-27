"use client";

import { addMailHolidays, type OurCitiesPage, removeMailHoliday } from "@eightblocks/contracts";
import { usualMailHolidays } from "@eightblocks/core/live";
import {
  Button,
  Field,
  Grid,
  Icon,
  Line,
  Lines,
  Muted,
  Note,
  Row,
  Sheet,
  Stack,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";

const USPS = "https://about.usps.com/newsroom/events/";

/** No page promises a box for one of these days (Web 10.16). Next year's are typed in every December. */
export function MailHolidays({
  today,
  holidays,
}: {
  readonly today: string;
  readonly holidays: OurCitiesPage["holidays"];
}) {
  const router = useRouter();
  const [adds, setAdds] = useState(false);
  const { busy, wrong, run } = useCall();
  const year = Number(today.slice(0, 4));
  const has = (y: number) => holidays.some((h) => h.on.startsWith(String(y)));
  /** The first year without any day, if it is this one or the next. */
  const missing = [year, year + 1].find((y) => !has(y)) ?? null;
  const fill = (y: number) =>
    void run(async () => {
      await askApi(addMailHolidays, { body: { days: usualMailHolidays(y).map((h) => ({ ...h })) } });
      router.refresh();
    });
  const remove = (on: string) =>
    void run(async () => {
      await askApi(removeMailHoliday, { params: { on } });
      router.refresh();
    });
  const coming = holidays.filter((h) => h.on >= today);
  return (
    <Stack gap={16} as="section">
      <Stack gap={6}>
        <Title>Days without mail</Title>
        <Muted>No page promises a box for one of these days. Next year’s list is needed in December.</Muted>
      </Stack>
      {missing ? (
        <Note
          kind={missing === year || today.slice(5) >= "12-01" ? "look" : "info"}
          live={false}
          title={`${missing} is empty`}
        >
          <Stack gap={10}>
            <span>
              We can fill in the usual eleven, worked out from their rules. Compare them with the{" "}
              <a className="inline" href={USPS} target="_blank" rel="noopener">
                list of USPS
              </a>
              .
            </span>
            <div>
              <Button look="second" small busy={busy} onClick={() => fill(missing)}>
                Fill in {missing}
              </Button>
            </div>
          </Stack>
        </Note>
      ) : null}
      {coming.length === 0 ? null : (
        <Lines label="Days without mail">
          {coming.map((h) => (
            <Line
              key={h.on}
              title={h.name}
              sub={h.on.startsWith(String(year)) ? w.day(h.on, today) : w.monthDayYear(h.on)}
            >
              <Button
                look="second"
                small
                aria-label={`Take out ${h.name}, ${w.monthDayYear(h.on)}`}
                onClick={() => remove(h.on)}
              >
                Take out
              </Button>
            </Line>
          ))}
        </Lines>
      )}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button look="second" small onClick={() => setAdds(true)}>
          <Icon name="plus" size={18} />
          Add a day
        </Button>
      </Row>
      {adds ? <DaySheet onClose={() => setAdds(false)} /> : null}
    </Stack>
  );
}

function DaySheet({ onClose }: { readonly onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ on: "", name: "" });
  const { busy, wrong, setWrong, run } = useCall();
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!f.on) return setWrong("Which day?");
    if (f.name.trim().length < 2) return setWrong("What is it called?");
    void run(async () => {
      await askApi(addMailHolidays, { body: { days: [{ on: f.on, name: f.name.trim() }] } });
      onClose();
      router.refresh();
    });
  };
  return (
    <Sheet title="Add a day without mail" onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          <Grid cols={[1, 2]} gap={14}>
            <Field
              label="Day"
              type="date"
              value={f.on}
              onChange={(e) => setF({ ...f, on: e.target.value })}
            />
            <Field label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Grid>
          <Wrong>{wrong}</Wrong>
          <div>
            <Button type="submit" busy={busy} full="phone">
              Add it
            </Button>
          </div>
        </Stack>
      </form>
    </Sheet>
  );
}
