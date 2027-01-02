"use client";

import { lookedUpTown, type OurCitiesPage } from "@eightblocks/contracts";
import {
  Button,
  Field,
  Grid,
  Icon,
  Muted,
  Note,
  Row,
  Sheet,
  Stack,
  State,
  Table,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { bpsOf } from "../../numbers/typed";

type Town = OurCitiesPage["towns"][number];

/** What each town takes on coffee and on everything else, and when one of us last looked (Web 10.16). */
export function TaxTowns({ page: p }: { readonly page: OurCitiesPage }) {
  const [open, setOpen] = useState<Town | "new" | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const looked = (t: Town) =>
    t.isToDo ? (
      <State key="l" tone="look">
        On your list
      </State>
    ) : t.checkedOn === null ? null : t.checkedOn === p.today ? (
      "Today"
    ) : (
      w.monthDayYear(t.checkedOn)
    );
  const states = [...new Map(p.towns.filter((t) => t.source).map((t) => [t.region, t.source])).entries()];
  return (
    <Stack gap={16} as="section">
      <Stack gap={6}>
        <Title>Sales tax by town</Title>
        <Muted>
          Neighbors differ, so a shop opens only when we have looked up its town. Rates change on January 1
          and July 1. On December 1 and June 1 every town is on your list again.
        </Muted>
      </Stack>
      <Table
        caption="Sales tax by town"
        columns={[
          { name: "Town", width: "24%" },
          { name: "Coffee", right: true, width: "13%" },
          { name: "Everything else", right: true, width: "16%" },
          { name: "Since", width: "17%" },
          { name: "Looked up", width: "17%" },
          { name: <span className="sr-only">Change it</span> },
        ]}
        rows={p.towns.map((t) => {
          const name = `${t.town}, ${t.region}`;
          const coming = t.coming
            ? `From ${w.monthDay(t.coming.from)}: ${w.taxPercent(t.coming.groceries)} and ${w.taxPercent(t.coming.general)}`
            : null;
          const edit = (
            <Button key="e" look="second" small aria-label={`Look up ${name}`} onClick={() => setOpen(t)}>
              Look up
            </Button>
          );
          return {
            key: name,
            cells: [
              <Stack key="n">
                <span>{name}</span>
                {coming ? <Muted size={13}>{coming}</Muted> : null}
              </Stack>,
              t.now ? w.taxPercent(t.now.groceries) : "",
              t.now ? w.taxPercent(t.now.general) : "",
              t.now ? w.monthDayYear(t.now.from) : "",
              looked(t),
              edit,
            ],
            phone: {
              title: name,
              sub: (
                <>
                  {t.now
                    ? `Coffee ${w.taxPercent(t.now.groceries)}, everything else ${w.taxPercent(t.now.general)}`
                    : "Nobody has looked it up"}
                  {coming ? (
                    <>
                      <br />
                      {coming}
                    </>
                  ) : null}
                  <br />
                  {t.isToDo || t.checkedOn === null ? null : "Looked up: "}
                  {looked(t)}
                </>
              ),
              action: edit,
            },
          };
        })}
      />
      <Row gap={10} wrap>
        {states.map(([region, source]) => (
          <a key={region} className="btn btn--second btn--small" href={source} target="_blank" rel="noopener">
            Rates of {w.stateName(region)}
            <Icon name="out" size={18} />
          </a>
        ))}
        <Button look="second" small onClick={() => setOpen("new")}>
          <Icon name="plus" size={18} />
          Add a town
        </Button>
      </Row>
      <div role="status">{told ? <Note title={told} live={false} /> : null}</div>
      {open ? (
        <TownSheet
          town={open === "new" ? null : open}
          today={p.today}
          onClose={() => setOpen(null)}
          onDone={setTold}
        />
      ) : null}
    </Stack>
  );
}

const typedRate = (bps: number | undefined): string => (bps === undefined ? "" : (bps / 100).toFixed(2));

function TownSheet({
  town: t,
  today,
  onClose,
  onDone,
}: {
  /** null: a new one. */
  readonly town: Town | null;
  readonly today: string;
  readonly onClose: () => void;
  readonly onDone: (told: string) => void;
}) {
  const router = useRouter();
  const last = t?.coming ?? t?.now ?? null;
  // It has not begun, or it began today. So its day can be put right, too.
  const isNew = last !== null && last.from >= today;
  const [f, setF] = useState({
    town: t?.town ?? "",
    region: t?.region ?? "",
    groceries: typedRate(last?.groceries),
    general: typedRate(last?.general),
    from: isNew ? last.from : today,
    source: t?.source ?? "",
  });
  const { busy, wrong, setWrong, run } = useCall();
  const set = (some: Partial<typeof f>) => {
    setF({ ...f, ...some });
    setWrong("");
  };
  const [groceries, general] = [bpsOf(f.groceries), bpsOf(f.general)];
  const isSame =
    last !== null &&
    groceries === last.groceries &&
    general === last.general &&
    (!isNew || f.from === last.from);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (f.town.trim().length < 2) return setWrong("Which town?");
    if (f.region.trim().length !== 2) return setWrong("Two letters for the state, like IL.");
    if (groceries === null || general === null) return setWrong("Both rates, like 2.50 and 10.50.");
    void run(
      async () => {
        const { isNew } = await askApi(lookedUpTown, {
          body: {
            town: f.town.trim(),
            region: f.region.trim(),
            groceries,
            general,
            from: f.from,
            source: f.source.trim(),
          },
        });
        onDone(
          isNew
            ? `${f.town.trim()} is saved. Every page counts with it ${f.from <= today ? "now" : `from ${w.monthDay(f.from)}`}.`
            : `${f.town.trim()} is still the same. That is written down for today.`,
        );
        onClose();
        router.refresh();
      },
      (error) =>
        error.details.hasBegun === false
          ? `The rate from ${w.monthDayYear(String(error.details.after))} has not begun yet. Put that one right first: its rates, or its day.`
          : error.details.after
            ? `A new rate starts after ${w.monthDayYear(String(error.details.after))}, the first day of the last one.`
            : error.details.field === "source" || error.code === "invalid_request"
              ? "Paste the address of the page of the state where it says so."
              : null,
    );
  };
  return (
    <Sheet title={t ? `Sales tax in ${t.town}` : "Add a town"} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          {t ? null : (
            <Grid cols={[1, 2]} gap={14}>
              <Field label="Town" value={f.town} onChange={(e) => set({ town: e.target.value })} />
              <Field
                label="State"
                maxLength={2}
                placeholder="IL"
                value={f.region}
                onChange={(e) => set({ region: e.target.value.toUpperCase() })}
              />
            </Grid>
          )}
          <Grid cols={[1, 2]} gap={14}>
            <Field
              label="Coffee beans, in percent"
              inputMode="decimal"
              value={f.groceries}
              onChange={(e) => set({ groceries: e.target.value })}
            />
            <Field
              label="Everything else, in percent"
              inputMode="decimal"
              value={f.general}
              onChange={(e) => set({ general: e.target.value })}
            />
          </Grid>
          <Muted size={15}>
            Beans count as groceries. Drinks, mugs and filters are everything else. The whole rate: state,
            county, transit and town together.
          </Muted>
          {isSame && !isNew ? null : (
            <div className="narrow-tool">
              <Field
                label="Since"
                type="date"
                value={f.from}
                onChange={(e) => set({ from: e.target.value })}
              />
            </div>
          )}
          <Field
            label="Where it says so"
            type="url"
            inputMode="url"
            placeholder="https://"
            help="The page of the state. The accountant may ask for it."
            value={f.source}
            onChange={(e) => set({ source: e.target.value })}
          />
          <Wrong>{wrong}</Wrong>
          <div>
            <Button type="submit" busy={busy} full="phone">
              {isSame ? "It is still the same" : "Save the rates"}
            </Button>
          </div>
        </Stack>
      </form>
    </Sheet>
  );
}
