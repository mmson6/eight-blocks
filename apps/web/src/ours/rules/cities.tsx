"use client";

import {
  addCity,
  announceCity,
  type CityRule,
  changeCity,
  type OurCitiesPage,
  openCity,
  setCityRule,
} from "@eightblocks/contracts";
import { KEEP_AFTER_HOLD_DAYS, NOTICE_DAYS, TIME_ZONES, UNDO_MINUTES } from "@eightblocks/core/live";
import {
  Button,
  Field,
  Grid,
  Icon,
  Muted,
  Note,
  Row,
  Select,
  Sheet,
  SmallTitle,
  Stack,
  State,
  Table,
  Text,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { centsOf, inField, wholeOf } from "../../numbers/typed";
import { paths } from "../../paths";

type City = OurCitiesPage["cities"][number];

const STATES = {
  live: { tone: "good", name: "Live" },
  planned: { tone: "look", name: "Planned" },
  paused: { tone: "look", name: "Paused" },
} as const;
const isAnnounced = (c: City): boolean => c.state.is === "planned" && c.state.isAnnounced;
const whoFiles = (c: City): string =>
  c.taxFiledBy === "eightblocks"
    ? "We do"
    : c.lineCents === null
      ? "Not checked yet"
      : `The shops, until ${w.price(c.lineCents)}`;
const shipsTo = (c: City): string =>
  c.shipsTo.length === 0 ? "Nowhere yet" : w.list(c.shipsTo.map(w.stateName));

/** Every city, and what one still needs before it opens (Web 10.16). */
export function CityTable({ page: p, mayAll }: { readonly page: OurCitiesPage; readonly mayAll: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<City | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const { busy, wrong, run } = useCall();
  const goLive = (c: City) =>
    void run(
      async () => {
        const { told: n } = await askApi(openCity, { params: { slug: c.slug } });
        setTold(
          `${c.name} is open.${n > 0 ? ` ${w.sentence(w.numberWord(n))} ${n === 1 ? "person who waited hears" : "people who waited hear"} it now.` : ""}`,
        );
        router.refresh();
      },
      (error) => (error.details.why === "lacks" ? "Something is still missing. Load the page again." : null),
    );
  const announce = (c: City) =>
    void run(async () => {
      await askApi(announceCity, { params: { slug: c.slug }, body: { on: !isAnnounced(c) } });
      router.refresh();
    });
  const planned = p.cities.filter((c) => c.state.is === "planned");
  return (
    <Stack gap={18}>
      <Table
        caption="Cities"
        columns={[
          { name: "City", width: "15%" },
          { name: "State", width: "10%" },
          { name: "Roasters listed", right: true, width: "11%" },
          { name: "Taking orders", right: true, width: "10%" },
          { name: "Ships to", width: "14%" },
          { name: "Sell ready bags for", width: "13%" },
          { name: "Sales tax filed by", width: "17%" },
          { name: <span className="sr-only">Change it</span> },
        ]}
        rows={p.cities.map((c) => {
          const state = (
            <State key="s" tone={STATES[c.state.is].tone}>
              {STATES[c.state.is].name}
            </State>
          );
          const edit = mayAll ? (
            <Button key="e" look="second" small aria-label={`Edit ${c.name}`} onClick={() => setOpen(c)}>
              Edit
            </Button>
          ) : null;
          return {
            key: c.slug,
            cells: [
              c.name,
              state,
              String(c.listed),
              String(c.open),
              shipsTo(c),
              w.count(c.rules.readySaleDays, "day"),
              whoFiles(c),
              edit,
            ],
            phone: {
              title: c.name,
              sub: (
                <>
                  {w.count(c.listed, "roaster")} listed, {c.open === 0 ? "none" : c.open} taking orders
                  <br />
                  Ships to {shipsTo(c)}. Sales tax: {whoFiles(c).toLowerCase()}
                </>
              ),
              under: state,
              action: edit,
            },
          };
        })}
      />
      <div role="status">{told ? <Note title={told} live={false} /> : null}</div>
      <Wrong>{wrong}</Wrong>
      {planned.map((c) => (
        <Note
          key={c.slug}
          live={false}
          kind={c.lacks.length > 0 ? "look" : "info"}
          title={c.lacks.length > 0 ? `${c.name} still needs` : `${c.name} can open`}
        >
          <Stack gap={10}>
            {c.lacks.length > 0 ? (
              <ul className="plain-list">
                {c.lacks.map((l) => (
                  <li key={l}>
                    <Text size={15}>{w.CITY_LACKS[l]}</Text>
                  </li>
                ))}
              </ul>
            ) : (
              <span>Then everybody can see it, and whoever waited for it gets one email.</span>
            )}
            {isAnnounced(c) ? <span>Everybody reads “Opening soon”, and can ask to hear when.</span> : null}
            {mayAll ? (
              <Row gap={10} wrap>
                {c.lacks.length === 0 ? (
                  <Button small busy={busy} onClick={() => goLive(c)}>
                    Open {c.name}
                  </Button>
                ) : null}
                {c.center ? (
                  <Button small look="second" busy={busy} onClick={() => announce(c)}>
                    {isAnnounced(c) ? `Do not show ${c.name} yet` : `Say that ${c.name} opens soon`}
                  </Button>
                ) : null}
              </Row>
            ) : null}
          </Stack>
        </Note>
      ))}
      <Muted size={15}>
        Before a new city goes live: the sales tax rules of its state, shipping across the state line, and a
        few good roasteries in the directory.
      </Muted>
      {open ? <CitySheet city={open} onClose={() => setOpen(null)} /> : null}
    </Stack>
  );
}

const WRONG: Readonly<Record<string, string>> = {
  name: "How is it called?",
  city: "The town in its middle, please.",
  region: "Two letters for the state, like WI.",
  postalCode: "We do not know this ZIP code.",
  shipsTo: "Two letters for each state, like IL, WI.",
};

export function AddCity() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button small onClick={() => setOpen(true)}>
        <Icon name="plus" size={18} />
        Add a city
      </Button>
      {open ? <CitySheet city={null} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** The middle of a city, where its shops ship, and who files. null: a new one. */
function CitySheet({ city: c, onClose }: { readonly city: City | null; readonly onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({
    name: c?.name ?? "",
    city: c?.center?.city ?? "",
    region: c?.center?.region ?? "",
    postalCode: c?.center?.postalCode ?? "",
    timeZone: c?.timeZone ?? TIME_ZONES[0]?.id ?? "",
    shipsTo: c?.shipsTo.join(", ") ?? "",
    taxFiledBy: c?.taxFiledBy ?? ("roastery" as City["taxFiledBy"]),
  });
  const { busy, wrong, setWrong, run } = useCall();
  const set = (some: Partial<typeof f>) => {
    setF({ ...f, ...some });
    setWrong("");
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (f.name.trim().length < 2) return setWrong(WRONG.name ?? "");
    if (f.region.trim().length !== 2) return setWrong(WRONG.region ?? "");
    const states = f.shipsTo.split(/[\s,]+/).filter(Boolean);
    if (states.some((s) => s.length !== 2)) return setWrong(WRONG.shipsTo ?? "");
    const center = { city: f.city, region: f.region, postalCode: f.postalCode };
    void run(
      async () => {
        if (c) {
          await askApi(changeCity, {
            params: { slug: c.slug },
            body: { name: f.name, center, shipsTo: states, taxFiledBy: f.taxFiledBy },
          });
        } else {
          const { slug } = await askApi(addCity, { body: { name: f.name, timeZone: f.timeZone, center } });
          router.replace(paths.admin("cities", { city: slug }));
        }
        onClose();
        router.refresh();
      },
      (error) =>
        error.details.why === "name"
          ? "Another place has this name."
          : (WRONG[String(error.details.field)] ?? null),
    );
  };
  return (
    <Sheet title={c ? `Edit ${c.name}` : "Add a city"} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          <Field
            label="Name"
            help="As people there call the region."
            maxLength={60}
            value={f.name}
            onChange={(e) => set({ name: e.target.value })}
          />
          <Grid cols={[1, 3]} gap={14}>
            <Field
              label="Town in its middle"
              value={f.city}
              onChange={(e) => set({ city: e.target.value })}
            />
            <Field
              label="State"
              maxLength={2}
              placeholder="WI"
              value={f.region}
              onChange={(e) => set({ region: e.target.value.toUpperCase() })}
            />
            <Field
              label="ZIP"
              inputMode="numeric"
              maxLength={5}
              value={f.postalCode}
              onChange={(e) => set({ postalCode: e.target.value })}
            />
          </Grid>
          <Muted size={15}>Boxes are priced to there, before somebody types an address.</Muted>
          {c ? (
            <>
              <Field
                label="Ships to"
                help="Two letters for each state. Another state needs a look at its sales tax first."
                placeholder="IL, WI"
                value={f.shipsTo}
                onChange={(e) => set({ shipsTo: e.target.value.toUpperCase() })}
              />
              <Select
                label="Who sends the sales tax to the state"
                value={f.taxFiledBy}
                onChange={(e) => set({ taxFiledBy: e.target.value as City["taxFiledBy"] })}
                options={[
                  { value: "roastery", label: "The shops" },
                  { value: "eightblocks", label: "We do" },
                ]}
              />
              {f.taxFiledBy === c.taxFiledBy ? null : (
                <Note kind="look" live={false} title="It counts for every order from now on">
                  <span>
                    {f.taxFiledBy === "eightblocks"
                      ? "Only once we are registered with the state. Ask the accountant first."
                      : "Then the shops send in what we set aside for them."}
                  </span>
                </Note>
              )}
            </>
          ) : (
            <Select
              label="Time zone"
              value={f.timeZone}
              onChange={(e) => set({ timeZone: e.target.value })}
              options={TIME_ZONES.map((z) => ({ value: z.id, label: z.name }))}
            />
          )}
          <Wrong>{wrong}</Wrong>
          <div>
            <Button type="submit" busy={busy} full="phone">
              {c ? "Save" : "Add it"}
            </Button>
          </div>
        </Stack>
      </form>
    </Sheet>
  );
}

/** The numbers of one city, for customers and for its shops. */
export function CityRulesPart({
  city: c,
  cities,
  mayAll,
}: {
  readonly city: City;
  readonly cities: readonly City[];
  readonly mayAll: boolean;
}) {
  const [open, setOpen] = useState<w.CityRuleLine | null>(null);
  const table = (title: string, lines: readonly w.CityRuleLine[]) => (
    <Table
      caption={`Rules of ${c.name}: ${title.toLowerCase()}`}
      columns={[
        { name: title, width: "44%" },
        { name: "Now", width: "38%" },
        { name: <span className="sr-only">Change it</span> },
      ]}
      rows={lines.map((l) => {
        const edit = mayAll ? (
          <Button key="e" look="second" small aria-label={`Edit: ${l.name}`} onClick={() => setOpen(l)}>
            Edit
          </Button>
        ) : null;
        return {
          key: l.name,
          cells: [l.name, l.says(c.rules), edit],
          phone: { title: l.name, sub: l.says(c.rules), action: edit },
        };
      })}
    />
  );
  return (
    <Stack gap={16} as="section">
      <Stack gap={6}>
        <Title>The rules of {c.name}</Title>
        <Muted>
          Each city has its own. A new number counts at once. What somebody has already been promised stays as
          it was.
        </Muted>
        {cities.length > 1 ? (
          <Row gap={14} wrap>
            {cities
              .filter((x) => x.slug !== c.slug)
              .map((x) => (
                <TextLink key={x.slug} to={paths.admin("cities", { city: x.slug })}>
                  {x.name}
                </TextLink>
              ))}
          </Row>
        ) : null}
      </Stack>
      <div className="halves" style={{ alignItems: "start" }}>
        <Stack gap={10}>
          <SmallTitle as="h3" className="on-phone">
            For customers
          </SmallTitle>
          {table("For customers", w.CITY_RULES_FOR_CUSTOMERS)}
        </Stack>
        <Stack gap={10}>
          <SmallTitle as="h3" className="on-phone">
            For roasteries
          </SmallTitle>
          {table("For roasteries", w.CITY_RULES_FOR_SHOPS)}
        </Stack>
      </div>
      <Muted size={15}>
        Three numbers are not here, because pages, messages and the law depend on them: {UNDO_MINUTES} minutes
        to undo, the {KEEP_AFTER_HOLD_DAYS} days a bag still waits after its hold, and {NOTICE_DAYS} days
        before a higher fee.
      </Muted>
      {open ? <RuleSheet key={open.name} city={c} line={open} onClose={() => setOpen(null)} /> : null}
    </Stack>
  );
}

/** Typed with two places after the point: dollars, or a percentage. */
const isShare = (rule: CityRule): boolean => rule === "wholesaleFirstBps" || rule === "wholesaleLaterBps";
const hasPoint = (rule: CityRule): boolean => rule === "autoApproveCents" || isShare(rule);
const shown = (rule: CityRule, n: number): string =>
  isShare(rule) ? w.percent(n) : hasPoint(rule) ? w.price(n) : String(n);

function RuleSheet({
  city: c,
  line: l,
  onClose,
}: {
  readonly city: City;
  readonly line: w.CityRuleLine;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState(
    l.rules.map((r) =>
      isShare(r) ? String(c.rules[r] / 100) : hasPoint(r) ? inField(c.rules[r]) : String(c.rules[r]),
    ),
  );
  const { busy, wrong, setWrong, run } = useCall();
  const values = l.rules.map((r, i) => (hasPoint(r) ? centsOf(typed[i] ?? "") : wholeOf(typed[i] ?? "")));
  const isFull = values.every((v): v is number => v !== null);
  const next = isFull ? { ...c.rules, ...Object.fromEntries(l.rules.map((r, i) => [r, values[i]])) } : null;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!isFull) return setWrong("A number, please.");
    let asked = l.rules[0];
    void run(
      async () => {
        for (const [i, rule] of l.rules.entries()) {
          const value = values[i] ?? 0;
          asked = rule;
          if (value !== c.rules[rule]) {
            await askApi(setCityRule, { params: { slug: c.slug, rule }, body: { value } });
          }
        }
        onClose();
        router.refresh();
      },
      ({ details }) =>
        details.why === "terms"
          ? `Customers would get less than our terms promise. First write to everybody with an account, on the page about fees. ${NOTICE_DAYS} days later this number can change.`
          : details.least !== undefined && asked
            ? `From ${shown(asked, Number(details.least))} to ${shown(asked, Number(details.most))}, please.`
            : null,
    );
  };
  return (
    <Sheet title={l.name} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          <Grid cols={[1, l.rules.length]} gap={14}>
            {l.rules.map((rule, i) => (
              <Field
                key={rule}
                label={l.asks[i] ?? l.name}
                inputMode={hasPoint(rule) ? "decimal" : "numeric"}
                value={typed[i] ?? ""}
                onChange={(e) => {
                  setTyped(typed.map((t, n) => (n === i ? e.target.value : t)));
                  setWrong("");
                }}
              />
            ))}
          </Grid>
          <Stack gap={4}>
            <SmallTitle as="h3">{next ? l.says(next) : l.says(c.rules)}</SmallTitle>
            {l.help ? <Muted size={15}>{l.help}</Muted> : null}
          </Stack>
          {l.inTerms ? (
            <Text size={15}>
              It stands in our terms, and every page says the new number at once. If customers would get less
              than before, everybody with an account hears it {NOTICE_DAYS} days earlier.
            </Text>
          ) : null}
          <Wrong>{wrong}</Wrong>
          <div>
            <Button type="submit" busy={busy} full="phone">
              Save
            </Button>
          </div>
        </Stack>
      </form>
    </Sheet>
  );
}
