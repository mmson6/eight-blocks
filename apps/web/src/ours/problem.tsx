import type { OurProblem } from "@eightblocks/contracts";
import { givenFrom, needsUs, REPORTS_COUNT_DAYS } from "@eightblocks/core/live";
import {
  Facts,
  Inline,
  Muted,
  Note,
  Panel,
  Photo,
  Row,
  SmallTitle,
  Split,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { SettleBothSides } from "./both-sides";
import { Decide } from "./decide";
import { problemPath } from "./problems";
import { StopRoast } from "./stop-roast";

/** "Rae Lind: not to their taste" */
export const problemTitle = (p: OurProblem): string => {
  const what = w.problemForUs(p.kind);
  return `${p.customer.name || "Somebody"}: ${what.charAt(0).toLowerCase()}${what.slice(1)}`;
};

/** What can be wrong with every bag of a roast, and not only with this one. */
const ABOUT_THE_ROAST: readonly OurProblem["kind"][] = [
  "old_date",
  "burnt_or_stale",
  "bad_smell_or_mold",
  "foreign_object",
  "felt_ill",
];

/** One problem that a person decides, or did (Web 10.6). */
export function ProblemPage({ problem: p }: { readonly problem: OurProblem }) {
  const at = (moment: string) => w.lately(moment, p.timeZone, p.today);
  const onlyStop = p.stops.length === 1 ? p.stops[0] : undefined;
  return (
    <Split width={320} gap={[28, 40]} side={<Person problem={p} />}>
      <Stack gap={[24, 32]}>
        {onlyStop ? (
          <Note kind="bad" title="This roast is stopped" live={false}>
            <Inline to={paths.admin(`problems/batch/${onlyStop.id}`)}>What is left to do for it</Inline>
          </Note>
        ) : p.stops.length > 1 ? (
          <Note
            kind="bad"
            title={`${w.sentence(w.numberWord(p.stops.length))} coffees are stopped`}
            live={false}
          >
            <Stack gap={8}>
              <span>
                It is a set, and nobody knows yet which coffee it was. Ask, then put the others back on sale.
              </span>
              {p.stops.map((s) => (
                <Inline key={s.id} to={paths.admin(`problems/batch/${s.id}`)}>
                  {s.coffee}
                </Inline>
              ))}
            </Stack>
          </Note>
        ) : null}
        {p.state.is === "we_call" && p.phone ? (
          <Note kind="bad" title={`Call ${w.firstName(p.customer.name) || "them"} now`} live={false}>
            <a className="link" href={`tel:${p.phone}`}>
              {w.phoneNumber(p.phone)}
            </a>
          </Note>
        ) : null}
        <Said problem={p} />
        {p.shopAnswer ? (
          <Stack gap={4}>
            <SmallTitle as="h2">The roastery answered</SmallTitle>
            <Text>
              {w.SHOP_ANSWERS[p.shopAnswer.answer] ?? p.shopAnswer.answer}
              {p.shopAnswer.note ? `: “${p.shopAnswer.note}”` : ""}
            </Text>
            {p.shopAnswer.at ? <Muted size={14}>{at(p.shopAnswer.at)}</Muted> : null}
          </Stack>
        ) : null}
        {p.decided ? <Decided problem={p} /> : null}
        {p.disagreement ? (
          <Stack gap={14} as="section">
            <Title>What the roastery says</Title>
            <Words
              text={p.disagreement.note ?? "Nothing written"}
              photos={p.disagreement.photos}
              from={w.shortShop(p.shop.name)}
              under={at(p.disagreement.at)}
            />
            {p.disagreement.settled ? (
              <Note
                kind="calm"
                title={p.disagreement.settled.shopWasRight ? "The roastery was right" : "We stayed with it"}
                live={false}
              >
                {p.disagreement.settled.text}
                {p.disagreement.settled.backCents > 0
                  ? ` ${w.usd(p.disagreement.settled.backCents)} went back to it.`
                  : ""}
              </Note>
            ) : p.state.is === "disagreed" ? (
              <SettleBothSides problem={p} />
            ) : null}
          </Stack>
        ) : null}
        {needsUs(p.state) ? <Decide key={`${p.state.is}:${p.second?.at}`} problem={p} /> : null}
        {p.coffee?.roastedOn && p.stops.length === 0 && ABOUT_THE_ROAST.includes(p.kind) ? (
          <StopRoast problem={p} />
        ) : null}
      </Stack>
    </Split>
  );
}

/** What somebody wrote, with their pictures. */
const Words = ({
  text,
  photos,
  from,
  under,
}: {
  readonly text: string;
  readonly photos: readonly string[];
  readonly from: string;
  readonly under: string;
}) => (
  <Stack gap={8}>
    <Text as="p" size={17} className="letter-text">
      “{text}”
    </Text>
    {photos.length > 0 ? (
      <Row gap={8} wrap>
        {photos.map((url, i) => (
          <a key={url} href={url} target="_blank" rel="noopener" aria-label={`Open picture ${i + 1}`}>
            <img src={url} alt={`From ${from}, ${i + 1}`} className="said__photo" />
          </a>
        ))}
      </Row>
    ) : null}
    <Muted size={14}>{under}</Muted>
  </Stack>
);

function Said({ problem: p }: { readonly problem: OurProblem }) {
  const from = p.customer.name || "The customer";
  const when = (at: string) => w.lately(at, p.timeZone, p.today);
  const inText = (at: string) => w.latelyInText(at, p.timeZone, p.today);
  return (
    <Row gap={14} align="top">
      {p.coffee?.photo ? (
        <Photo photo={p.coffee.photo} name={p.coffee.name} height={120} width={120} decorative />
      ) : null}
      <Stack gap={10} className="grow">
        <strong>
          {p.coffee
            ? `${w.count(p.bags, "bag")} of ${p.coffee.name}, ${p.coffee.size}, ${w.shortShop(p.shop.name)}`
            : w.shortShop(p.shop.name)}
        </strong>
        {p.first.note || p.first.photos.length > 0 ? (
          <Words
            text={p.first.note ?? "Only a photo"}
            photos={p.first.photos}
            from={from}
            under={when(p.first.at)}
          />
        ) : (
          <Muted size={14}>Nothing written, {inText(p.first.at)}</Muted>
        )}
        {p.second ? (
          <Words
            text={p.second.note ?? "Look again"}
            photos={p.second.photos}
            from={from}
            under={`Asked again ${inText(p.second.at)}`}
          />
        ) : null}
        <Muted size={14}>
          Order <Inline to={paths.admin(`orders/${p.number}`)}>{p.number}</Inline>
          {p.earlier[0] ? <>, {earlierWords(p)}</> : null}
        </Muted>
      </Stack>
    </Row>
  );
}

/** "second report about taste, the first was Mar 2 (refunded)" */
function earlierWords(p: OurProblem): string {
  const same = p.earlier.filter((e) => e.kind === p.kind);
  const [first] = same;
  if (!first) return `${w.count(p.earlier.length, "other problem")} before`;
  const how = { refund: "refunded", new_bag: "a new bag", nothing: "nothing given" }[first.with];
  return `the ${w.ordinal(same.length + 1)} of this kind, the last was ${w.monthDay(first.on, p.today)} (${how})`;
}

function Decided({ problem: p }: { readonly problem: OurProblem }) {
  const d = p.decided;
  if (!d) return null;
  const by = d.by === "rule" ? "The rule" : d.by === "customer" ? "The customer chose" : d.by;
  const given = givenFrom(p.state);
  const what =
    given === "new_bag"
      ? `A new bag${d.newBag ? `, ${d.newBag}` : ""}`
      : given === "refund"
        ? `${w.usd(d.cents)} went back`
        : p.state.is === "said_no"
          ? "We said no"
          : "Answered, nothing given";
  return (
    <Stack gap={8} as="section">
      <Title>What came of it</Title>
      <Facts
        rows={[
          ["Result", what],
          ["Decided by", `${by}, ${w.latelyInText(d.at, p.timeZone, p.today)}`],
          given !== "nothing" && d.pays !== null && ["Who paid", w.PAYERS[d.pays]],
        ]}
      />
      {d.answer ? (
        <Panel>
          <Text as="p" className="letter-text">
            {d.answer}
          </Text>
        </Panel>
      ) : null}
    </Stack>
  );
}

const Person = ({ problem: p }: { readonly problem: OurProblem }) => {
  const { customer: c } = p;
  return (
    <Stack gap={16}>
      <Panel>
        <Stack gap={4}>
          <SmallTitle as="h2">{c.name || "The customer"}</SmallTitle>
          <Facts
            rows={[
              ["Orders", String(c.orders)],
              ["Spent", w.usd(c.spentCents)],
              [`Reports, ${REPORTS_COUNT_DAYS} days`, String(c.last90)],
              [
                "About them",
                <Inline key="c" to={paths.admin(`customers/${c.id}`)}>
                  Open
                </Inline>,
              ],
            ]}
          />
        </Stack>
      </Panel>
      {p.decided === null ? (
        <Panel>
          <Stack gap={4}>
            <SmallTitle as="h2">Why a person</SmallTitle>
            <Muted>{w.WHY_PERSON[p.why]}.</Muted>
          </Stack>
        </Panel>
      ) : null}
      {p.earlier.length > 0 ? (
        <Panel>
          <Stack gap={4}>
            <SmallTitle as="h2">Before</SmallTitle>
            <Facts
              rows={p.earlier.map((e) => [
                w.monthDay(e.on, p.today),
                <Inline key={e.id} to={problemPath(e.id)}>
                  {w.problemForUs(e.kind)}
                </Inline>,
              ])}
            />
          </Stack>
        </Panel>
      ) : null}
      {p.shop.phone ? (
        <Muted size={14}>
          {p.shop.name}:{" "}
          <a className="link" href={`tel:${p.shop.phone}`}>
            {w.phoneNumber(p.shop.phone)}
          </a>
        </Muted>
      ) : null}
    </Stack>
  );
};
