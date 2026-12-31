"use client";

import { type CoffeeSheet, changeCoffee, type SizeOfCoffee, setCoffeeState } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Chips,
  Field,
  Grid,
  Icon,
  Inline,
  Line,
  Lines,
  Muted,
  Panel,
  Photo,
  Row,
  Rule,
  Select,
  SmallTitle,
  Split,
  Stack,
  State,
  Table,
  Text,
  TextArea,
  TextLink,
  Toggle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { METHODS, MISSING, WARNING } from "./shelf-words";
import { SizeSheet } from "./size-sheet";

const TASTES = Object.entries(w.TASTES).map(([value, label]) => ({ value, label }));
const ROASTS = [
  { value: "light", label: "Light" },
  { value: "medium", label: "Medium" },
  { value: "dark", label: "Dark" },
];

/** What stands in the fields, as words. */
const fieldsOf = (c: CoffeeSheet) => ({
  name: c.name,
  taste: c.taste ?? "",
  roastLevel: c.roastLevel ?? "",
  notes: c.notes.join(", "),
  decaf: c.decaf,
  organic: c.organic,
  flavored: c.flavored,
  ingredients: c.ingredients ?? "",
  allergens: c.allergens ?? "",
  origin: c.origin ?? "",
  producer: c.producer ?? "",
  process: c.process ?? "",
  variety: c.variety ?? "",
  grownAt: c.grownAt ?? "",
  harvest: c.harvest ?? "",
  description: c.description ?? "",
  bestFrom: c.bestFrom?.toString() ?? "",
  bestUntil: c.bestUntil?.toString() ?? "",
  maxBags: c.maxBags?.toString() ?? "",
  onSaleFrom: c.onSaleFrom ?? "",
  onSaleUntil: c.onSaleUntil ?? "",
  days: [...c.days],
});
type Fields = ReturnType<typeof fieldsOf>;

const text = (typed: string) => typed.trim() || null;
const whole = (typed: string) => (/^\d+$/.test(typed.trim()) ? Number(typed) : null);

/** Only what is different goes to the server, so two people can work on one coffee. */
function changesOf(before: Fields, now: Fields) {
  const all = {
    name: now.name.trim(),
    taste: (now.taste || null) as CoffeeSheet["taste"],
    roastLevel: (now.roastLevel || null) as CoffeeSheet["roastLevel"],
    notes: now.notes
      .split(/[,;]/)
      .map((n) => n.trim())
      .filter(Boolean)
      .slice(0, 6),
    decaf: now.decaf,
    organic: now.organic,
    flavored: now.flavored,
    ingredients: text(now.ingredients),
    allergens: text(now.allergens),
    origin: text(now.origin),
    producer: text(now.producer),
    process: text(now.process),
    variety: text(now.variety),
    grownAt: text(now.grownAt),
    harvest: text(now.harvest),
    description: text(now.description),
    bestFrom: whole(now.bestFrom),
    bestUntil: whole(now.bestUntil),
    maxBags: whole(now.maxBags),
    onSaleFrom: now.onSaleFrom || null,
    onSaleUntil: now.onSaleUntil || null,
    days: now.days,
  };
  const different = (key: keyof Fields) => JSON.stringify(before[key]) !== JSON.stringify(now[key]);
  return Object.fromEntries(Object.entries(all).filter(([key]) => different(key as keyof Fields))) as Partial<
    typeof all
  >;
}

const Part = ({
  title,
  sub,
  children,
}: {
  readonly title: string;
  readonly sub?: string;
  readonly children: ReactNode;
}) => (
  <section className="part">
    <Stack gap={2}>
      <SmallTitle as="h2">{title}</SmallTitle>
      {sub ? <Muted as="p">{sub}</Muted> : null}
    </Stack>
    {children}
  </section>
);

/** Everything about one coffee (Web 8.2). Sizes, photos and recipes save by themselves, the rest with "Save". */
export function CoffeeForm({
  shop,
  market,
  isOpen,
  today,
  timeZone,
  coffee: c,
  ends,
}: {
  readonly shop: string;
  readonly market: string;
  /** The shop has opened, so a customer finds this coffee. */
  readonly isOpen: boolean;
  readonly today: string;
  readonly timeZone: string;
  readonly coffee: CoffeeSheet;
  /** The green page suggests a last day. It stands in the field, and nothing is saved yet. */
  readonly ends?: string | undefined;
}) {
  const router = useRouter();
  const [before, setBefore] = useState(() => fieldsOf(c));
  const [now, setNow] = useState(ends ? { ...before, onSaleUntil: ends } : before);
  const [saved, setSaved] = useState(false);
  const [size, setSize] = useState<SizeOfCoffee | "new" | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const set = (some: Partial<Fields>) => {
    setNow({ ...now, ...some });
    setSaved(false);
    setWrong("");
  };
  const typed = (key: keyof Fields) => ({
    value: String(now[key]),
    onChange: (e: { readonly target: { readonly value: string } }) => set({ [key]: e.target.value }),
  });

  /** Returns false when something in the fields cannot be right. */
  const save = async (): Promise<boolean> => {
    const numbers = [
      [now.bestFrom, "“Best from” is a number of days."],
      [now.bestUntil, "“Best until” is a number of days."],
    ] as const;
    for (const [value, says] of numbers) {
      if (value.trim() !== "" && whole(value) === null) {
        setWrong(says);
        return false;
      }
    }
    if (w.mostBags(now.maxBags) === false) {
      setWrong(w.MOST_BAGS_WRONG);
      return false;
    }
    const [from, until] = [whole(now.bestFrom), whole(now.bestUntil)];
    if ((from === null) !== (until === null) || (from !== null && until !== null && from >= until)) {
      setWrong(w.BEST_DAYS_WRONG);
      return false;
    }
    if (now.onSaleFrom && now.onSaleUntil && now.onSaleFrom > now.onSaleUntil) {
      setWrong("It would end before it starts. Please check the two days.");
      return false;
    }
    if (now.name.trim() === "") {
      setWrong(MISSING.name);
      return false;
    }
    const body = changesOf(before, now);
    if (Object.keys(body).length > 0) {
      await askApi(changeCoffee, { params: { shop, id: c.id }, body });
      setBefore(now);
    }
    return true;
  };
  const press = () =>
    run(
      async () => {
        if (!(await save())) return;
        setSaved(true);
        router.refresh();
      },
      (error) => w.numberWrong(error.details),
    );
  const onSale = c.status === "published" && c.saleState === "on_sale";
  const turn = (on: boolean) =>
    run(
      async () => {
        if (!(await save())) return;
        await askApi(setCoffeeState, {
          params: { shop, id: c.id },
          body: { state: on ? "on_sale" : "sold_out" },
        });
        router.refresh();
      },
      (error) => w.numberWrong(error.details),
    );
  const missing = c.missing.length > 0 && c.status !== "published";
  const seesNumbers = c.sizes.some((s) => s.keeps);
  const next = c.allDays.find((d) => now.days.includes(d.id));
  return (
    <>
      <Split
        width={320}
        gap={[36, 56]}
        side={
          <Stack gap={16}>
            <Stack gap={10}>
              <Text strong size={14}>
                Photos
              </Text>
              <Photo photo={c.photos.find((p) => !p.turnedAway) ?? null} name={c.name} height={300} />
              {c.photos.some((p) => p.turnedAway) ? (
                <Text tone="warning" size={14}>
                  We could not take one of your photos. See why.
                </Text>
              ) : null}
              <div>
                <ButtonLink look="second" small to={paths.shop(shop, `coffees/${c.id}/photos`)}>
                  {c.photos.length > 0 ? "Change photos" : "Add a photo"}
                </ButtonLink>
              </div>
            </Stack>
            <Panel>
              <Stack gap={6}>
                <Toggle
                  label="On sale"
                  sub={
                    onSale
                      ? "Customers see it now"
                      : c.status === "draft"
                        ? "A draft. Nobody sees it yet"
                        : c.status === "archived"
                          ? "Archived"
                          : c.saleState === "season_over"
                            ? "Done for the season"
                            : "Sold out"
                  }
                  on={onSale}
                  disabled={busy || missing}
                  onChange={turn}
                />
                {onSale && c.next ? (
                  <TextLink to={paths.shop(shop, `coffees/${c.id}/sold-out`)}>
                    {c.without ? `Sold out for ${w.monthDay(c.without)}` : "Sold out for one roast only"}
                  </TextLink>
                ) : null}
                <Rule />
                {c.missing.length > 0 ? (
                  <Stack gap={6} as="ul" className="plain-list">
                    {c.missing.map((m) => (
                      <li key={m}>
                        <Text size={14}>{MISSING[m]}</Text>
                      </li>
                    ))}
                  </Stack>
                ) : null}
                {c.warnings.map((warning) => (
                  <Muted as="p" size={14} key={warning}>
                    {WARNING[warning]}
                  </Muted>
                ))}
                <Muted as="p" size={14}>
                  {c.missing.length === 0 ? "Nothing is missing. " : ""}
                  Last changed {w.when(w.dayAt(c.changedAt, timeZone), today)}
                  {c.changedBy ? ` by ${w.firstName(c.changedBy)}` : ""}.
                </Muted>
              </Stack>
            </Panel>
            <Wrong>{wrong}</Wrong>
            <Button full busy={busy} onClick={press}>
              Save
            </Button>
            <p className="t t--muted" role="status" style={{ textAlign: "center" }}>
              {saved ? "Saved." : ""}
            </p>
            {isOpen && c.status === "published" ? (
              <ButtonLink look="second" full to={paths.coffee(market, shop, c.slug)}>
                See it as a customer
              </ButtonLink>
            ) : null}
          </Stack>
        }
      >
        <Stack gap={[36, 48]}>
          <Part title="What it is">
            <Stack gap={16}>
              <Field label="Name" maxLength={80} {...typed("name")} />
              <Grid cols={[1, 2]} gap={14}>
                <Select
                  label="Taste"
                  help="Customers filter by it."
                  options={[...(now.taste ? [] : [{ value: "", label: "Choose one" }]), ...TASTES]}
                  {...typed("taste")}
                />
                <Select
                  label="Roast"
                  options={[...(now.roastLevel ? [] : [{ value: "", label: "Choose one" }]), ...ROASTS]}
                  {...typed("roastLevel")}
                />
              </Grid>
              <Field
                label="Three tasting notes"
                help="With commas: jasmine, peach, black tea"
                maxLength={120}
                {...typed("notes")}
              />
              <Row gap={28} wrap style={{ rowGap: 0 }}>
                <Check checked={now.decaf} onChange={(e) => set({ decaf: e.target.checked })}>
                  Decaf
                </Check>
                <Check checked={now.organic} onChange={(e) => set({ organic: e.target.checked })}>
                  Certified organic
                </Check>
                <Check checked={now.flavored} onChange={(e) => set({ flavored: e.target.checked })}>
                  Flavor added
                </Check>
              </Row>
              {now.organic && !c.organicPaper ? (
                <Muted as="p">
                  The word “organic” needs a certificate.{" "}
                  <Inline to={paths.shop(shop, "open/business")}>Send us yours</Inline>, and it can stand on
                  the page.
                </Muted>
              ) : null}
              {now.flavored ? (
                <Grid cols={[1, 2]} gap={14}>
                  <Field
                    label="Ingredients"
                    help="The law wants the list on the page."
                    maxLength={500}
                    {...typed("ingredients")}
                  />
                  <Field label="Allergens" optional maxLength={200} {...typed("allergens")} />
                </Grid>
              ) : null}
            </Stack>
          </Part>

          <Part
            title={seesNumbers ? "Sizes, prices, and what you keep" : "Sizes and prices"}
            {...(seesNumbers
              ? { sub: "What stays with you after beans, bag, card fee, and commission." }
              : {})}
          >
            <Stack gap={14}>
              {c.sizes.length > 0 ? (
                <Table
                  caption="Sizes and prices"
                  columns={[
                    { name: "Size" },
                    { name: "Price", right: true },
                    ...(seesNumbers
                      ? [
                          { name: "Your counter", right: true },
                          { name: "Eight Blocks, again", right: true },
                          { name: "First order", right: true },
                        ]
                      : []),
                    { name: "On sale" },
                    { name: <span className="sr-only">Change it</span> },
                  ]}
                  rows={c.sizes.map((s) => {
                    const edit = (
                      <Button
                        key="button"
                        look="second"
                        small
                        aria-label={`Edit ${s.label}`}
                        onClick={() => setSize(s)}
                      >
                        Edit
                      </Button>
                    );
                    const on = (
                      <State key="state" {...(s.available ? { tone: "good" as const } : {})}>
                        {s.available ? "Yes" : "No"}
                      </State>
                    );
                    const keeps = s.keeps;
                    return {
                      key: s.id,
                      phone: {
                        title: `${s.label}, ${w.price(s.cents)}`,
                        sub: s.available
                          ? keeps
                            ? `You keep ${w.usd(keeps.counter)}, here ${w.usd(keeps.again)}`
                            : "On sale"
                          : "Not on sale",
                        action: edit,
                      },
                      cells: [
                        s.label,
                        w.usd(s.cents),
                        ...(seesNumbers
                          ? [
                              keeps ? w.usd(keeps.counter) : "",
                              keeps ? w.usd(keeps.again) : "",
                              keeps ? w.usd(keeps.first) : "",
                            ]
                          : []),
                        on,
                        edit,
                      ],
                    };
                  })}
                />
              ) : null}
              <div>
                <Button look="second" small onClick={() => setSize("new")}>
                  <Icon name="plus" size={18} />
                  Add a size
                </Button>
              </div>
              {!seesNumbers && c.madeOf !== null ? (
                <Muted as="p">
                  <Inline to={paths.shop(shop, "review/start/beans")}>Say what your beans cost</Inline>, and
                  this table shows what a bag leaves you.
                </Muted>
              ) : null}
            </Stack>
          </Part>

          <Part title="When you roast it" sub="Without a day or a ready bag it cannot go on sale.">
            <Stack gap={12}>
              {c.allDays.length > 0 ? (
                <Chips
                  label="Roast days"
                  wrap
                  options={c.allDays.map((d) => ({ value: d.id, label: w.weekdayShort(d.weekday) }))}
                  chosen={now.days}
                  onPress={(id) =>
                    set({
                      days: now.days.includes(id) ? now.days.filter((d) => d !== id) : [...now.days, id],
                    })
                  }
                />
              ) : (
                <Muted as="p">You have no roast day yet.</Muted>
              )}
              <div>
                <Inline to={paths.shop(shop, "days")}>
                  {c.allDays.length > 0 ? "Roast on another day" : "Add a roast day"}
                </Inline>
              </div>
              <Grid cols={[1, 3]} gap={14}>
                <Field
                  label="Most bags in one roast"
                  optional
                  inputMode="numeric"
                  help={
                    next
                      ? `When it is full, orders go to the next ${w.weekdayLong(next.weekday)}.`
                      : "When it is full, orders go to the next roast."
                  }
                  {...typed("maxBags")}
                />
                <Field label="On sale from" optional type="date" {...typed("onSaleFrom")} />
                <Field
                  label="Until"
                  optional
                  type="date"
                  help={
                    ends && now.onSaleUntil === ends
                      ? `The green lasts until then. Press “Save” to end it on ${w.monthDay(ends)}.`
                      : "When the green runs out."
                  }
                  {...typed("onSaleUntil")}
                />
              </Grid>
            </Stack>
          </Part>

          {c.madeOf ? <MadeFrom shop={shop} coffee={c} /> : null}

          <Part title="Where it comes from" sub="Only what you know. Empty lines do not show.">
            <Grid cols={[1, 2]} gap={14}>
              <Field label="Origin" maxLength={120} {...typed("origin")} />
              <Field label="Producer" maxLength={120} {...typed("producer")} />
              <Field label="Process" maxLength={80} {...typed("process")} />
              <Field label="Variety" maxLength={120} {...typed("variety")} />
              <Field label="Grown at" maxLength={60} {...typed("grownAt")} />
              <Field label="Harvest" optional maxLength={60} {...typed("harvest")} />
            </Grid>
            <TextArea
              label="In your words"
              optional
              rows={4}
              maxLength={2000}
              help="Who grew it, why you chose it. No web addresses."
              {...typed("description")}
            />
          </Part>

          <Part title="How to drink it">
            <Stack gap={14}>
              <Grid cols={[2, 3]} gap={14}>
                <Field
                  label="Best from day"
                  inputMode="numeric"
                  help="Days after the roast"
                  {...typed("bestFrom")}
                />
                <Field label="Best until day" inputMode="numeric" {...typed("bestUntil")} />
              </Grid>
              <Lines className="rows--lined" label="Brew recipes">
                {c.recipes.map((r) => {
                  const last = r.steps.at(-1)?.at ?? 0;
                  return (
                    <Line
                      key={r.method}
                      title={`${METHODS[r.method]}, ${r.coffeeGrams} g to ${r.waterGrams} g`}
                      sub={
                        r.steps.length > 0
                          ? `${w.count(r.steps.length, "step")}, ${w.minutesAndSeconds(last)}${last < 3600 ? " minutes" : ""}. Customers see it step by step.`
                          : "No steps yet."
                      }
                    >
                      <ButtonLink
                        look="second"
                        small
                        label={`Edit ${METHODS[r.method]}`}
                        to={paths.shop(shop, `coffees/${c.id}/recipe`, { with: r.method })}
                      >
                        Edit
                      </ButtonLink>
                    </Line>
                  );
                })}
                <Line
                  title={c.recipes.length > 0 ? "Another way to brew it" : "How you brew it"}
                  sub="A good bag can taste dull with the wrong water or grind."
                >
                  <ButtonLink look="second" small to={paths.shop(shop, `coffees/${c.id}/recipe`)}>
                    Add a recipe
                  </ButtonLink>
                </Line>
              </Lines>
            </Stack>
          </Part>
        </Stack>
      </Split>
      {size ? (
        <SizeSheet
          shop={shop}
          coffee={c}
          size={size === "new" ? null : size}
          onClose={() => setSize(null)}
          onSaved={() => {
            setSize(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function MadeFrom({ shop, coffee: c }: { readonly shop: string; readonly coffee: CoffeeSheet }) {
  const lots = c.madeOf ?? [];
  const parts = (l: (typeof lots)[number]) => [
    l.shareBps >= 10_000 ? "All of it" : w.percent(l.shareBps),
    l.centsPerLb === null ? null : `${w.usd(l.centsPerLb)} a pound`,
    l.lbInShop === null ? null : `${Math.round(l.lbInShop)} lb in the shop`,
  ];
  return (
    <Part title="Made from" sub="So we know what it costs you and when it runs out.">
      <Lines className="rows--lined" label="Green coffee">
        {lots.length === 0 ? (
          <Line title="Not set yet" sub="Only you see it.">
            <ButtonLink look="second" small to={paths.shop(shop, "review/start/beans")}>
              Set it
            </ButtonLink>
          </Line>
        ) : (
          lots.map((l, i) => (
            <Line
              key={l.lotId}
              title={l.lot ? `${l.name}, lot ${l.lot}` : l.name}
              to={paths.shop(shop, `ahead/green/${l.lotId}`)}
              sub={`${parts(l).filter(Boolean).join(", ")}${i === 0 && c.lossBps !== null ? `, loses ${w.percent(c.lossBps)} in the roaster` : ""}`}
            >
              {i === 0 ? (
                <ButtonLink
                  look="second"
                  small
                  label="Edit the green coffee"
                  to={paths.shop(shop, `ahead/green/${l.lotId}/edit`)}
                >
                  Edit
                </ButtonLink>
              ) : null}
            </Line>
          ))
        )}
      </Lines>
    </Part>
  );
}
