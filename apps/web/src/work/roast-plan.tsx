import type { CoffeeAtWork, PlanCoffee, RoastPlan, Work } from "@eightblocks/contracts";
import {
  ButtonLink,
  Figure,
  Icon,
  Inline,
  Legend,
  Line,
  Lines,
  Muted,
  Note,
  OnPhone,
  P,
  Panel,
  placeColor,
  Row,
  SegBar,
  SmallTitle,
  Split,
  Stack,
  Table,
  Text,
  TextLink,
  Tips,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { paths } from "../paths";
import { BusinessLine } from "../wholesale/business-line";
import { ChangeAmounts } from "./amounts";
import { packed, waitForAnother } from "./pack-lines";
import { AllRoasted, PackList, RoastItToday, UndoRoasted } from "./roasted";

export const PLACES = [
  { key: "here", name: "Eight Blocks", color: placeColor.eightblocks },
  { key: "website", name: "Your website", color: placeColor.website },
  { key: "wholesale", name: "Wholesale", color: placeColor.wholesale },
  { key: "shelf", name: "For the shelf", color: placeColor.counter },
] as const;

const gramsFor = (c: PlanCoffee, place: (typeof PLACES)[number]["key"]): number =>
  // What cafés and offices order here is wholesale, too. The rest of it the shop types in.
  place === "here" ? c.hereGrams : c.extra[place] + (place === "wholesale" ? c.businessGrams : 0);

/** "Today, Apr 15" for a button of the day chooser. */
const dayName = (on: string, today: string) =>
  on === today
    ? { phone: "Today", computer: `Today, ${w.monthDay(on)}` }
    : { phone: w.day(on, today), computer: `${w.weekdayName(on)}, ${w.monthDay(on)}` };

export const planTitle = (plan: RoastPlan, today: string) => {
  const when = plan.on === today ? "Today" : w.day(plan.on, today);
  return (
    <>
      <span className="on-phone">Roast plan</span>
      <span className="on-computer">
        {plan.grams === 0
          ? `${when}: nothing to roast yet`
          : `${when}: ${w.pounds(plan.grams)}${plan.batches ? ` in ${w.count(plan.batches, "batch", "batches")}` : ""}`}
      </span>
    </>
  );
};
export const planSub = (plan: RoastPlan, work: Work): string =>
  `${w.longDay(plan.on).replace(/, (\w{3})\w* /, ", $1 ")}. Orders ${plan.status === "open" ? "close" : "closed"} ${w.dayAndTime(plan.orderBy, work.timeZone, work.today).replace(/, \w{3} \d+,/, ",")}`;

interface Props {
  readonly work: Work;
  readonly plan: RoastPlan;
}
const isLead = (work: Work): boolean => work.role === "owner" || work.role === "manager";
/** Closed a day early, or roasted on the evening before: the bags carry the day of the tap. */
const mayRoast = (plan: RoastPlan, work: Work): boolean =>
  plan.status !== "roasted" && (plan.on <= work.today || plan.status === "closed");
const somebodyWaits = (plan: RoastPlan): boolean => plan.orders + plan.businesses.length > 0;
const bagsOf = (rows: readonly { readonly bags: number }[]): number => rows.reduce((n, r) => n + r.bags, 0);

/** How much of each coffee, then what to pack (Web 7.3). After the roast, what to do with it (7.5). */
export function RoastPlanPage({
  work,
  plan,
  ask = false,
}: Props & {
  /** An email asked "Did you roast today?", and they said yes there. */
  readonly ask?: boolean;
}) {
  const later = waitForAnother(plan);
  const isSomeRoasted =
    plan.toSetAside.length + plan.toShip.length > 0 ||
    plan.pack.some((p) => p.roasted && later.has(p.number));
  return (
    <Stack gap={[22, 36]}>
      <DayChooser work={work} plan={plan} />
      <WhatHappened work={work} plan={plan} hear={plan.orders - later.size} />
      {isSomeRoasted ? <PackList shop={work.slug} plan={plan} /> : null}
      <Split
        width={340}
        gap={[28, 56]}
        side={
          <Stack gap={16}>
            {mayRoast(plan, work) ? <ItIsRoasted work={work} plan={plan} ask={ask} /> : null}
            {isLead(work) && plan.status === "open" && !plan.isClosing && plan.on > work.today ? (
              <ADayEarly work={work} plan={plan} />
            ) : null}
            <WhereItComesFrom work={work} plan={plan} />
          </Stack>
        }
      >
        <WhatToRoast work={work} plan={plan} />
      </Split>
      {plan.pack.length > 0 && !isSomeRoasted ? <ThenPack work={work} plan={plan} /> : null}
      {plan.businesses.length > 0 ? <ForBusinesses work={work} plan={plan} /> : null}
    </Stack>
  );
}

/** `hear`: so many customers get an email about it. */
function WhatHappened({ work, plan, hear }: Props & { readonly hear: number }) {
  const some = plan.coffees.filter((c) => c.roasted).map((c) => w.shortCoffee(c.name));
  return (
    <>
      {plan.movedFrom ? (
        <Note live={false} title={`Moved here from ${w.day(plan.movedFrom, work.today)}`}>
          <span>Everybody in it knows the new day.</span>
        </Note>
      ) : null}
      {plan.isClosing ? (
        <Note title="Orders for it are closed">
          <span>In a minute the plan is complete, with the regular orders in it.</span>
        </Note>
      ) : null}
      {plan.status === "roasted" && plan.roastedAt ? (
        <Note title={`Roasted at ${w.time(plan.roastedAt, work.timeZone)}`}>
          {plan.undoUntil ? (
            <>
              <span>{whoHears(hear, w.time(plan.undoUntil, work.timeZone))}</span>
              <div className="note__act">
                <UndoRoasted shop={work.slug} id={plan.id} />
              </div>
            </>
          ) : (
            <span>{whoHeard(hear)}</span>
          )}
        </Note>
      ) : null}
      {plan.status !== "roasted" && plan.undoUntil ? (
        <Note title={`${w.list(some)} ${some.length === 1 ? "is" : "are"} roasted`}>
          <span>
            Whoever has all of their coffee hears it at {w.time(plan.undoUntil, work.timeZone)}. Until then
            you can undo it.
          </span>
          <div className="note__act">
            <UndoRoasted shop={work.slug} id={plan.id} />
          </div>
        </Note>
      ) : null}
      {plan.stopped.map((s) => (
        <Note key={s.id} kind="bad" live={false} title={`${s.coffee} is stopped`}>
          <span>
            {w.stayHere(s.bags)}.{" "}
            <Inline to={paths.shop(work.slug, `problems/stopped/${s.id}`)}>What is left to do</Inline>
          </span>
        </Note>
      ))}
    </>
  );
}
const whoHears = (n: number, time: string): string =>
  n === 0
    ? `You can undo it until ${time}.`
    : `${w.count(n, "customer")} ${n === 1 ? "hears" : "hear"} it at ${time}. Until then you can undo it.`;
function whoHeard(n: number): string {
  if (n === 0) return "No order from here waited for it.";
  return `${n === 1 ? "Your customer has" : `${w.count(n, "customer")} have`} been told.`;
}

function whatTheTapDoes({ orders, businesses }: RoastPlan): string {
  if (orders > 1)
    return `We email the ${orders} customers here ten minutes later and move their orders to “ready to pack”.`;
  if (orders === 1)
    return "We email the customer here ten minutes later and move their order to “ready to pack”.";
  return businesses.length > 0
    ? "Only cafés and offices wait for it. Press the button, then pack their bags below."
    : "No order from here waits for it. Press the button, and the bags for your shelf count as roasted today.";
}
function ItIsRoasted({ work, plan, ask }: Props & { readonly ask: boolean }) {
  return (
    <Panel as="section">
      <Stack gap={12}>
        <SmallTitle as="h2">When everything is out of the roaster</SmallTitle>
        <P size={15}>{whatTheTapDoes(plan)}</P>
        <AllRoasted shop={work.slug} plan={plan} today={work.today} open={ask} />
        {plan.coffees.length > 1 && plan.orders > 0 ? (
          <ButtonLink look="second" full to={paths.shop(work.slug, `roasts/${plan.on}/some`)}>
            Only some coffees
          </ButtonLink>
        ) : null}
        {isLead(work) && somebodyWaits(plan) ? (
          <TextLink to={paths.shop(work.slug, `roasts/${plan.on}/move`)}>Not today</TextLink>
        ) : null}
      </Stack>
    </Panel>
  );
}

const ADayEarly = ({ work, plan }: Props) => (
  <Panel as="section">
    <Stack gap={12}>
      <SmallTitle as="h2">A day early?</SmallTitle>
      <P size={15}>
        {soFar(plan)} Before a holiday or a repair you can close the orders now and roast it today.
      </P>
      <RoastItToday shop={work.slug} plan={plan} />
    </Stack>
  </Panel>
);

function WhereItComesFrom({ work, plan }: Props) {
  const mayMove = isLead(work) && plan.status !== "roasted" && !mayRoast(plan, work) && somebodyWaits(plan);
  return (
    <Stack gap={6}>
      <SmallTitle as="h2">Where the amounts come from</SmallTitle>
      <Muted as="p">
        Orders here, your own website, what cafés and offices take, and what usually leaves the shelf until
        the next roast.
      </Muted>
      <span>
        {/* Whoever unloads the truck. The owner has a page with the price for it. */}
        {work.role === "staff" ? (
          <TextLink to={paths.shop(work.slug, "green")}>Green coffee arrived</TextLink>
        ) : (
          <TextLink to={paths.shop(work.slug, "ahead/roasting")}>How much to roast</TextLink>
        )}
      </span>
      {mayMove ? (
        <span>
          <TextLink to={paths.shop(work.slug, `roasts/${plan.on}/move`)}>Move this roast</TextLink>
        </span>
      ) : null}
    </Stack>
  );
}

function WhatToRoast({ work, plan }: Props) {
  const to = (page: string) => paths.shop(work.slug, page);
  const isDone = plan.status === "roasted";
  const guessed = isDone ? [] : plan.coffees.filter((c) => !c.lossKnown).map((c) => c.name);
  return (
    <Stack gap={[12, 16]}>
      <OnPhone>
        <Row between align="baseline">
          <Title>Roast</Title>
          <Figure size={26}>{w.pounds(plan.grams)}</Figure>
        </Row>
      </OnPhone>
      {plan.coffees.length === 0 ? (
        <Text as="p" tone="muted">
          Nobody has ordered for this roast yet. You can add your own bags now, and orders from here join
          them.
        </Text>
      ) : (
        <>
          <Tips>
            <ul className="roast-cards">
              {plan.coffees.map((c) => (
                <RoastCard key={c.id} coffee={c} plan={plan} work={work} />
              ))}
            </ul>
          </Tips>
          <Legend items={PLACES.map((p) => ({ name: p.name, color: p.color }))} />
        </>
      )}
      {guessed.length > 0 ? (
        <Muted as="p">
          Coffee gets lighter in the roaster. For {w.list(guessed)} we took what is usual for{" "}
          {guessed.length === 1 ? "its" : "their"} roast.{" "}
          <TextLink to={to("roasts/weigh")}>Weigh your batches</TextLink>, and soon we use your own number.
        </Muted>
      ) : null}
      {plan.regular.length > 0 ? (
        <Muted as="p">
          Regular orders add {w.count(bagsOf(plan.regular), "bag")} when orders close{" "}
          {w.dayAndTime(plan.orderBy, work.timeZone, work.today)}:{" "}
          {w.list(plan.regular.map((r) => `${r.bags} ${r.name}`))}. They are not in these amounts yet.
        </Muted>
      ) : null}
      {plan.gifts.length > 0 ? (
        <Muted as="p">
          {bagsOf(plan.gifts) === 1 ? "A gift waits" : "Gifts wait"} for an address:{" "}
          {w.list(plan.gifts.map((g) => `${g.bags} ${g.name}`))}. Their place is kept, and they are not in
          these amounts yet. Without an answer they move to your next roast.
        </Muted>
      ) : null}
      <Row gap={10} wrap>
        {isDone ? null : <ChangeAmounts shop={work.slug} plan={plan} today={work.today} />}
        <ButtonLink look="second" small to={to("roasts/log")}>
          Roast log
        </ButtonLink>
      </Row>
      {plan.machine || !isLead(work) ? null : (
        <Muted as="p">
          Tell us how much your roaster takes, and we work out the batches.{" "}
          <TextLink to={to("machine")}>Your roaster</TextLink>
        </Muted>
      )}
    </Stack>
  );
}

const ThenPack = ({ work, plan }: Props) => (
  <Stack gap={14} as="section">
    <Row between gap={16} wrap>
      <Stack gap={2}>
        <Title>Then pack for Eight Blocks</Title>
        <Muted>
          {w.count(w.bagsIn(plan.pack), "bag")}, {w.count(plan.orders, "order")}
        </Muted>
      </Stack>
      <Row gap={8}>
        <ButtonLink look="second" small to={paths.shop(work.slug, "stickers", { roast: plan.on })}>
          Stickers
        </ButtonLink>
        <ButtonLink look="second" small to={paths.shop(work.slug, `roasts/${plan.on}/pack`)}>
          <Icon name="print" size={18} />
          Print
        </ButtonLink>
      </Row>
    </Row>
    <PackTable plan={plan} />
  </Stack>
);

/** 5 lb bags for cafés and offices (Web 13.6), one line for each of them. */
function ForBusinesses({ work, plan }: { readonly work: Work; readonly plan: RoastPlan }) {
  const to = (page: string, query = {}) => paths.shop(work.slug, page, query);
  return (
    <Stack gap={14} as="section">
      <Row between gap={16} wrap>
        <Stack gap={2}>
          <Title>For cafés and offices</Title>
          <Muted>
            {w.pounds(plan.businessGrams)}, {w.count(plan.businesses.length, "order")}
          </Muted>
        </Stack>
        <ButtonLink look="second" small to={to("wholesale/week", { from: plan.on })}>
          The whole week
        </ButtonLink>
      </Row>
      <Lines label="For cafés and offices" className="rows--lined">
        {plan.businesses.map((b) => (
          <BusinessLine key={b.number} shop={work.slug} bags={b} today={work.today} />
        ))}
      </Lines>
    </Stack>
  );
}

function DayChooser({ work, plan }: { readonly work: Work; readonly plan: RoastPlan }) {
  const at = plan.days.findIndex((d) => d.on === plan.on);
  const from = Math.max(0, Math.min(at, plan.days.length - 3));
  const days = plan.days.slice(from, from + 3);
  if (days.length < 2) return null;
  return (
    <nav aria-label="Roast days" className="segments segments--links">
      {days.map((d) => {
        const name = dayName(d.on, work.today);
        return (
          <Link
            key={d.on}
            href={paths.shop(work.slug, `roasts/${d.on}`)}
            aria-current={d.on === plan.on ? "page" : undefined}
          >
            <span className="on-phone">{name.phone}</span>
            <span className="on-computer">{name.computer}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function RoastCard({
  coffee: c,
  plan,
  work,
}: {
  readonly coffee: CoffeeAtWork;
  readonly plan: RoastPlan;
  readonly work: Work;
}) {
  const each = c.batches?.eachGrams ?? 0;
  // The amounts can change in the middle of a roast. Then the ones that are missing have another size than the first ones.
  const toGo = c.roasted ? 0 : (c.batches?.count ?? 0) - c.done.length;
  const mix =
    c.madeOf.length > 1 && each > 0
      ? `Each batch: ${w.list(c.madeOf.map((m) => `${w.pounds((each * m.shareBps) / 10_000, 1)} ${m.name}`))}`
      : c.madeOf.length > 1
        ? w.list(c.madeOf.map((m) => `${w.percent(m.shareBps)} ${m.name}`))
        : "One coffee, nothing to mix";
  return (
    <li>
      <Row between align="top" gap={16}>
        <Stack gap={2}>
          <Text strong size={[18, 20]}>
            {c.name}
          </Text>
          <Muted>{mix}</Muted>
        </Stack>
        <Stack className="t--right" style={{ flex: "none" }}>
          <Figure size={[24, 30]}>
            {c.batches && toGo > 0
              ? `${toGo} × ${w.pounds(each, 1)}`
              : c.batches && c.done.length > 0
                ? w.pounds(
                    c.done.reduce((n, b) => n + (b.greenGrams ?? each), 0),
                    1,
                  )
                : w.pounds(c.greenGrams, 1)}
          </Figure>
          <Muted size={14}>
            {c.done.length === 0 ? "green to weigh" : toGo > 0 ? "green still to weigh" : "green in it"}
          </Muted>
        </Stack>
      </Row>
      <SegBar
        label={c.name}
        height={30}
        width={350}
        of="of this coffee"
        parts={PLACES.map((p) => ({
          name: p.name,
          value: gramsFor(c, p.key),
          color: p.color,
          text: w.poundsShort(gramsFor(c, p.key)),
        }))}
      />
      <Row between gap={16}>
        <Muted>
          {c.without ? "Nobody can order it for this roast anymore. " : ""}
          {c.done.length > 0 && c.batches
            ? `${c.done.filter((b) => b.state !== "in_work").length} of ${w.count(c.batches.count, "batch", "batches")} done. `
            : ""}
          {w.pounds(c.grams)} roasted
          {c.batches && c.batches.extraGrams > 200 ? `, ${w.pounds(c.batches.extraGrams)} left over` : ""}
        </Muted>
        {(plan.on <= work.today || plan.status === "closed") && !c.isBlend ? (
          <ButtonLink
            look="second"
            small
            to={paths.shop(work.slug, "roasts/weigh", { coffee: c.id })}
            label={`Weigh a batch, ${c.name}`}
          >
            Weigh a batch
          </ButtonLink>
        ) : null}
      </Row>
    </li>
  );
}

/** "6 bags so far, and about 3 more usually come." */
const soFar = (plan: RoastPlan): string => {
  const bags = plan.pack.reduce((n, p) => n + p.quantity, 0);
  return [
    `${w.sentence(w.count(bags, "bag"))} so far`,
    plan.usualMore ? `, and about ${plan.usualMore} more usually come by then` : "",
    ".",
  ].join("");
};

const ways = (row: ReturnType<typeof packed>[number]): string =>
  [row.pickup ? `${row.pickup} pickup` : null, row.ship ? `${row.ship} ship` : null]
    .filter(Boolean)
    .join(", ");

function PackTable({ plan }: { readonly plan: RoastPlan }) {
  const rows = packed(plan.pack);
  return (
    <>
      <OnPhone>
        <Lines label="What to pack">
          {rows.map((r) => (
            <Line
              key={r.key}
              title={`${r.name} × ${r.bags}`}
              sub={w.sentence(
                [r.whole ? `${r.whole} whole bean` : null, r.ground || null].filter(Boolean).join(", "),
              )}
            />
          ))}
        </Lines>
      </OnPhone>
      <div className="on-computer">
        <Table
          caption="What to pack"
          columns={[
            { name: "Pack", width: "34%" },
            { name: "Whole bean", width: "18%" },
            { name: "Ground", width: "26%" },
            { name: "For" },
          ]}
          rows={rows.map((r) => ({ key: r.key, cells: [r.name, r.whole || "", r.ground, ways(r)] }))}
        />
      </div>
    </>
  );
}
