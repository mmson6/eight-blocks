import type { WeekPage } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Facts,
  type FallRow,
  Falls,
  Halves,
  Inline,
  KEEP,
  Muted,
  Note,
  OUT,
  P,
  placeColor,
  Row,
  SmallTitle,
  Stack,
  Table,
  Text,
  TextLink,
  TimeLines,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Opens } from "../frames/for-books";
import { paths } from "../paths";
import { StepList } from "./step-list";
import { PlaceMark } from "./todo";

// One week of the business (Web 15.1, 15.12, 18.10, 18.11). The same page for whoever leads the shop, for an
// accountant, and for somebody on the team who may see the review and nothing behind it.

export type Sees = "changes" | "reads" | "review_only";
const OPENS: Readonly<Record<Sees, Opens>> = { changes: "all", reads: "books", review_only: "none" };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const signed = (dollars: number): string => `${dollars > 0 ? "+" : ""}${w.dollars(dollars)}`;
const weekWithYear = (from: string, until: string): string =>
  `${w.weekName(from, until)}, ${until.slice(0, 4)}`;

const CHANGE: Readonly<Record<string, { readonly name: string; readonly color: string }>> = {
  eightblocks: { name: "Eight Blocks", color: placeColor.eightblocks },
  website: { name: "Your website", color: placeColor.website },
  counter: { name: "Counter", color: placeColor.counter },
  wholesale: { name: "Wholesale", color: placeColor.wholesale },
  drinks: { name: "Drinks and food", color: "#8A7F73" },
  shop: { name: "Costs of the shop", color: OUT[2] },
  not_sold: { name: "Coffee nobody paid for", color: OUT[1] },
  one_offs: { name: "Paid once", color: OUT[1] },
};

export function wentRows(p: WeekPage): FallRow[] {
  const dollarsOf = (what: string) => p.went.find((x) => x.what === what)?.dollars ?? 0;
  const out = (name: string, what: string, sub: string, color: string): FallRow[] =>
    dollarsOf(what) === 0 && what !== "shop"
      ? []
      : [{ name, sub, value: dollarsOf(what), text: w.dollars(dollarsOf(what)), kind: "out", color }];
  const [once] = p.oneOffs;
  const bags = `${w.count(p.bags, "bag")}${p.wholesaleBags > 0 ? ` and ${w.count(p.wholesaleBags, "wholesale bag")}` : ""}`;
  const isRepair = p.oneOffs.length > 0 && p.oneOffs.every((o) => o.category === "repairs");
  return [
    {
      name: p.complete ? "Sales" : "Sales, as far as we know them",
      sub: p.about ? `About ${bags}` : bags,
      value: dollarsOf("sales"),
      text: w.dollars(dollarsOf("sales")),
      kind: "in",
    },
    ...(dollarsOf("drinks") > 0
      ? [
          {
            name: "Drinks and food, after milk and cups",
            sub: `${w.whole(p.drinksSales)} less ${Math.round(p.drinksCostBps / 100)}¢ of each dollar`,
            value: dollarsOf("drinks"),
            text: w.dollars(dollarsOf("drinks")),
            kind: "in" as const,
          },
        ]
      : []),
    ...out("Beans", "beans", `${w.count(p.greenLb, "lb", "lb")} of green`, OUT[0]),
    ...out("Bags and labels", "packaging", w.count(p.bags + p.wholesaleBags, "bag"), OUT[1]),
    ...out("Card fees and commission", "fees", "All payment services together", OUT[1]),
    ...out("Postage", "postage", "The part customers did not pay", OUT[1]),
    ...out("Coffee nobody paid for", "not_sold", "Tastings, gifts, a burnt batch", OUT[1]),
    ...out(
      "The shop",
      "shop",
      `Rent, wages, power, and the rest, for 7 days${p.oneOffs.length > 0 ? "" : ". No repairs this week"}`,
      OUT[2],
    ),
    ...out(
      isRepair ? "Repairs" : "Paid once",
      "one_offs",
      p.oneOffs.length === 1 && once
        ? `${once.paidTo}${once.note ? `, ${w.goesOn(once.note)}` : ""}, paid once`
        : p.oneOffs.map((o) => o.paidTo).join(", "),
      OUT[2],
    ),
    {
      name: p.kept > 0 ? "What the week cost you" : p.complete ? "What you kept" : "Kept, at least",
      sub: "Before income tax and your own pay",
      value: dollarsOf("kept"),
      text: w.dollars(dollarsOf("kept")),
      kind: "left",
    },
  ];
}

function KeptBars({ p }: { readonly p: WeekPage }) {
  const last = p.bars.length - 1;
  const only = p.bars.length === 1;
  return (
    <ChartBox
      title="What you kept, week by week"
      sub="After beans, bags, fees, postage, and the costs of the shop"
      note={
        p.bars.some((b) => !b.complete)
          ? "A pale week with a number missing is left out of the average."
          : undefined
      }
      table={
        <Table
          caption="What was kept in each week"
          columns={[
            { name: "Week", width: "34%" },
            { name: "Sales", right: true },
            { name: "Kept", right: true },
            { name: "Of sales", right: true },
          ]}
          rows={[...p.bars].reverse().map((b) => ({
            key: b.from,
            cells: [
              w.weekName(b.from, b.until),
              w.whole(b.sales),
              `${b.complete ? "" : "At least "}${w.whole(b.kept)}`,
              `${Math.round(b.keptBps / 100)}%`,
            ],
          }))}
        />
      }
    >
      <Columns
        label={`What was kept in ${p.bars.length === 1 ? "the only week so far" : `each of the last ${p.bars.length} weeks`}`}
        unit="dollars"
        height={270}
        data={p.bars.map((b, i) => ({
          value: b.kept,
          label: only || (last - i) % 4 === 0 ? w.monthDay(b.from) : "",
          name: w.weekName(b.from, b.until),
          text: `${b.complete ? "" : "At least "}${w.whole(b.kept)}`,
          strong: i === last,
          ...(i === last ? { over: w.whole(b.kept) } : {}),
          ...(b.complete ? {} : { color: "#E3E0DA" }),
        }))}
        {...(p.average !== null && p.bars.length >= 4
          ? { goal: { value: p.average, label: `Average of 8 weeks, ${w.whole(p.average)}` } }
          : {})}
      />
    </ChartBox>
  );
}

function Changed({ p, shop, sees }: { readonly p: WeekPage; readonly shop: string; readonly sees: Sees }) {
  const c = p.changed;
  return (
    <Stack gap={[12, 16]}>
      <Stack gap={2}>
        {c ? (
          <>
            <Text size={[20, 24]} style={{ fontWeight: 500, letterSpacing: "-0.025em", lineHeight: 1.3 }}>
              {c.dollars === 0
                ? "The same as the week before"
                : `${c.dollars < 0 ? "−" : "+"}${w.dollars(Math.abs(c.dollars))} since the week before`}
            </Text>
            <Muted size={[14, 15]}>What each place left, after its bags were paid for</Muted>
          </>
        ) : (
          <Text size={[20, 24]} style={{ fontWeight: 500, letterSpacing: "-0.025em", lineHeight: 1.3 }}>
            {p.weeksSoFar === 1 ? "Your first week" : "No complete week before this one"}
          </Text>
        )}
      </Stack>
      {c ? (
        <ul className="changes">
          {c.parts.map((x) => (
            <li key={x.what}>
              <PlaceMark color={CHANGE[x.what]?.color ?? OUT[2]}>
                {x.what === "one_offs"
                  ? x.dollars < 0
                    ? "Something paid once"
                    : "Nothing paid once this time"
                  : (CHANGE[x.what]?.name ?? x.what)}
              </PlaceMark>
              <Text strong className="num">
                {signed(x.dollars)}
              </Text>
            </li>
          ))}
        </ul>
      ) : null}
      {p.notes.map((n) => (
        <Note key={n.id} title={`Your note, ${w.monthDay(n.on)}`}>
          <span>{n.body}</span>
          {sees === "changes" ? (
            <span>
              <Inline to={paths.shop(shop, "review/note", { id: n.id, on: n.on, back: "week" })}>
                Change it
              </Inline>
            </span>
          ) : null}
        </Note>
      ))}
      {sees === "changes" ? (
        <span>
          <TextLink to={paths.shop(shop, "review/note", { on: p.until, back: "week" })}>Add a note</TextLink>
        </span>
      ) : null}
    </Stack>
  );
}

function Paid({ p }: { readonly p: WeekPage }) {
  const { paid } = p;
  if (!paid) {
    return (
      <Stack gap={8}>
        <SmallTitle>When had the week paid for the shop?</SmallTitle>
        <P>
          That needs the days, and one number for a whole week does not know them. A file from your register
          or your store does.
        </P>
      </Stack>
    );
  }
  const day = paid.day === null ? null : DAYS_LONG[paid.day];
  return (
    <ChartBox
      title={day ? `By ${day} the week had paid for the shop` : "This week did not pay for the shop"}
      sub="What bags left, added up day by day"
      note={
        day
          ? `From ${day} on, every bag you sold was yours.`
          : "That happens. Look at the average of eight weeks, not at one."
      }
      table={
        <Table
          caption="What bags left, added up"
          columns={[{ name: "Day" }, { name: "Added up", right: true }]}
          rows={DAYS_LONG.map((d, i) => ({ key: d, cells: [d, w.whole(paid.upTo[i] ?? 0)] }))}
        />
      }
    >
      <TimeLines
        label="What the bags left, added up over the week"
        unit="dollars"
        height={230}
        area
        series={[{ name: "Left after bag costs", color: KEEP, points: [...paid.upTo] }]}
        names={DAYS_LONG}
        words={DAYS}
        floor={{ value: paid.need, label: `The shop: ${w.whole(paid.need)}` }}
      />
    </ChartBox>
  );
}

/** Something is missing: the number that is there is the least it can be. */
function Missing({ p, shop, sees }: { readonly p: WeekPage; readonly shop: string; readonly sees: Sees }) {
  const [one] = p.missing;
  if (!one) return null;
  const names = w.list(p.missing.map((m) => w.placeSales(m.place)));
  const isOne = p.missing.length === 1;
  return (
    <Note
      kind="look"
      title={`${w.sentence(names)} ${isOne && one.place === "wholesale" ? "is" : "are"} missing`}
    >
      <span>
        {isOne && one.lastDay ? `The last number is for the time until ${w.day(one.lastDay)}. ` : ""}
        Everything below is without {isOne ? "it" : "them"}, so the real number is higher.
      </span>
      {sees === "changes" ? (
        <Row gap={10} wrap>
          {p.missing.some((m) => m.place !== "drinks") ? (
            <ButtonLink
              small
              to={paths.shop(shop, "review/files/new", {
                place: one.place === "drinks" ? undefined : one.place,
              })}
            >
              Upload the file
            </ButtonLink>
          ) : null}
          <ButtonLink look="second" small to={paths.shop(shop, "review/week", { week: p.from })}>
            Type one number
          </ButtonLink>
        </Row>
      ) : null}
    </Note>
  );
}

export function WeekView({
  p,
  shop,
  today,
  sees,
}: {
  readonly p: WeekPage;
  readonly shop: string;
  readonly today: string;
  readonly sees: Sees;
}) {
  const link = (to: string, words: string) =>
    sees === "review_only" ? words : <Inline to={paths.shop(shop, to)}>{words}</Inline>;
  const once = p.oneOffs.length > 0;
  const steps = (
    <StepList
      shop={shop}
      today={today}
      steps={p.steps}
      answered={p.answered}
      mayAnswer={sees === "changes"}
      opens={OPENS[sees]}
    />
  );
  const went = (
    <Stack gap={[14, 18]} as="section">
      <Stack gap={4}>
        <Title>Where the {w.whole(p.sales)} went</Title>
        {p.sales > 0 && p.complete ? (
          <Muted size={16}>
            {p.kept >= 0
              ? `Of every dollar, ${Math.round(p.keptBps / 100)} cents stayed with you.`
              : "More went out than came in."}
          </Muted>
        ) : null}
      </Stack>
      <Falls label="Where the money of the week went" rows={wentRows(p)} />
    </Stack>
  );
  const years = (
    <Stack gap={[14, 18]}>
      <SmallTitle>The same week, other years</SmallTitle>
      <Facts
        rows={[
          ["This week a year before", p.yearBefore === null ? "No numbers yet" : w.whole(p.yearBefore)],
          p.best && ["Your best week", `${w.whole(p.best.kept)}, ${w.weekName(p.best.from, p.best.until)}`],
          p.average !== null && ["Average of 8 weeks", w.whole(p.average)],
          p.goal
            ? ["Your goal", link("review/goal", `${w.whole(p.goal.cents)} a week`)]
            : sees === "changes"
              ? ["Your goal", link("review/goal", "Set one")]
              : null,
          p.saidBefore && [
            "What this page said first",
            `${w.whole(p.saidBefore.kept)}. A number came in later`,
          ],
        ]}
      />
      <Stack gap={2}>
        <Text strong>What “kept” means</Text>
        <Muted>
          What is left of the week’s sales after its beans, bags, fees, the shop, and repairs. Your own pay
          and income tax come out of it.
        </Muted>
        {sees === "review_only" ? null : (
          <span>
            <TextLink to={paths.shop(shop, "review/how", { week: p.from })} size={15}>
              How is this worked out?
            </TextLink>
          </span>
        )}
      </Stack>
    </Stack>
  );

  if (p.loss) {
    const { loss } = p;
    const why = [
      once ? "A repair or something else that is paid once" : null,
      loss.movedRoast ? "a moved roast" : null,
    ].filter((x) => x !== null);
    return (
      <Stack gap={[36, 56]}>
        {why.length > 0 || p.average !== null ? (
          <Note
            kind="info"
            title={why.length > 0 ? `${w.sentence(w.list(why))} fell into this week` : "One week is one week"}
          >
            <span>
              {why.length > 0 ? `${why.length === 2 ? "Both happen" : "It happens"} once. ` : ""}
              {p.average !== null ? `Your average of 8 weeks is still ${w.whole(p.average)} a week.` : ""}
            </span>
          </Note>
        ) : null}
        {went}
        <Halves>
          <Stack gap={[10, 14]}>
            <SmallTitle>
              {loss.moreBags === null
                ? "An average bag leaves nothing"
                : `${w.count(loss.moreBags, "more bag")} would have paid for it`}
            </SmallTitle>
            {loss.leftPerBag !== null && loss.moreADay !== null ? (
              <P>
                An average bag leaves about {w.usd(loss.leftPerBag)}. That is {w.numberWord(loss.moreADay)}{" "}
                more on each open day.
              </P>
            ) : null}
            <span>
              <TextLink to={paths.shop(shop, "review/how", { week: p.from })} size={15}>
                How is this worked out?
              </TextLink>
            </span>
          </Stack>
          <Stack gap={[12, 16]}>
            <SmallTitle>What it changes</SmallTitle>
            <Facts
              rows={[
                p.aside !== null && ["For income tax", link("tax/income", "Nothing to put aside this week")],
                once && ["What was paid once", "Counts once, in this week"],
                p.goal && ["Your goal", link("review/goal", `Still ${w.whole(p.goal.cents)} a week`)],
              ]}
            />
            {sees === "changes" ? (
              <span>
                <ButtonLink
                  look="second"
                  small
                  to={paths.shop(shop, "review/note", { on: p.until, back: "week" })}
                >
                  Add a note
                </ButtonLink>
              </span>
            ) : null}
          </Stack>
        </Halves>
        <Halves wide={1.4} gap={[40, 72]}>
          <KeptBars p={p} />
          <Changed p={p} shop={shop} sees={sees} />
        </Halves>
        {steps}
      </Stack>
    );
  }

  return (
    <Stack gap={[44, 72]}>
      <Missing p={p} shop={shop} sees={sees} />
      <Halves wide={1.4} gap={[40, 72]}>
        <KeptBars p={p} />
        <Changed p={p} shop={shop} sees={sees} />
      </Halves>
      {steps}
      {went}
      <Halves>
        <Paid p={p} />
        {years}
      </Halves>
    </Stack>
  );
}
export { weekWithYear };
