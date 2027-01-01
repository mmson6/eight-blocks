import type { Work } from "@eightblocks/contracts";
import { givenFrom, isCostKnown, SECOND_LOOK_DAYS } from "@eightblocks/core/live";
import {
  ButtonLink,
  Facts,
  Muted,
  Note,
  Panel,
  Photo,
  Row,
  SmallTitle,
  Split,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { AnswerQuestion } from "./answer-question";
import { AgreeButton, FromShelf } from "./buttons";
import type { ProblemAnswer } from "./problem-words";

const Side = ({ title, children }: { readonly title: string; readonly children: string }) => (
  <Panel>
    <Stack gap={8}>
      <SmallTitle as="h2">{title}</SmallTitle>
      <Muted as="p">{children}</Muted>
    </Stack>
  </Panel>
);

/** What they wrote, with their pictures. */
function Said({ work, problem: p }: { readonly work: Work; readonly problem: ProblemAnswer }) {
  return (
    <Row gap={14} align="top">
      {p.photos.length === 0 && p.photo ? (
        <Photo photo={p.photo} name={p.coffee ?? ""} height={120} width={120} decorative />
      ) : null}
      <Stack gap={8} className="grow">
        <strong>
          {w.shortName(p.name)}, {p.number}
          {[p.coffee ?? "", p.coffee ? w.bagsMeant(p.bags, p.items[0]?.quantity ?? 0) : ""]
            .filter(Boolean)
            .map((x) => `, ${x}`)}
        </strong>
        {p.note ? <Text>“{p.note}”</Text> : null}
        {p.photos.length > 0 ? (
          <Row gap={8} wrap>
            {p.photos.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noopener" aria-label={`Open picture ${i + 1}`}>
                <img src={url} alt={`From ${w.firstName(p.name)}, ${i + 1}`} className="said__photo" />
              </a>
            ))}
          </Row>
        ) : null}
        <Muted size={14}>
          {w.dayAndTime(p.at, work.timeZone, work.today)}
          {p.photos.length > 0 ? `, ${w.count(p.photos.length, "photo")}` : ""}
        </Muted>
      </Stack>
    </Row>
  );
}

/** A question that only the shop can answer (Web 14.2). */
export function QuestionPage({
  work,
  problem: p,
  answer,
}: {
  readonly work: Work;
  readonly problem: ProblemAnswer;
  /** Chosen already in the email. */
  readonly answer: string | undefined;
}) {
  const q = p.question;
  if (!q || p.state.is !== "asks_shop") return null;
  const until = w.dayAndTime(p.state.answerBy, work.timeZone, work.today);
  const first = w.firstName(p.name);
  const given = q.handedOver;
  const same = q.sameName.filter((s) => s.isSame);
  const like = q.sameName.filter((s) => !s.isSame);
  const proof = given?.proof
    ? { name: "by name", code: "by code", qr: "by QR code", count: "by the count" }[given.proof]
    : null;
  return (
    <Split
      width={340}
      gap={[28, 56]}
      side={
        <Stack gap={16}>
          <Side title="If you do not answer">
            {`After ${until} we believe the customer. ${first} gets a new bag, and it comes out of your next payout.`}
          </Side>
          {p.kind === "given_to_someone_else" ? (
            <Side title="So it does not happen again">
              When two people share a first name, the page asks for the last name before you hand over.
            </Side>
          ) : null}
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <Panel>
          <Said work={work} problem={p} />
        </Panel>
        <Facts
          rows={[
            given && [
              "In your books",
              `Handed over ${[w.dayAndTime(given.at, work.timeZone, work.today), given.by ? `by ${given.by}` : null, proof].filter(Boolean).join(", ")}`,
            ],
            same.length > 0 && [
              `${w.sentence(w.numberWord(same.length + 1))} named ${first} that day`,
              <Stack key="names">
                {given ? <span>{`${w.shortName(p.name)} at ${w.time(given.at, work.timeZone)}`}</span> : null}
                {same.map((s) => (
                  <span key={s.at}>{`${s.name} at ${w.time(s.at, work.timeZone)}`}</span>
                ))}
              </Stack>,
            ],
            like.length > 0 && [
              "A name like it on that day",
              w.list(like.map((s) => `${s.name} at ${w.time(s.at, work.timeZone)}`)),
            ],
            ["Please answer by", until],
          ]}
        />
        <AnswerQuestion
          shop={work.slug}
          id={p.id}
          first={first}
          picked={given !== null}
          nextRoast={q.nextRoast ? w.day(q.nextRoast, work.today) : null}
          chosen={answer}
        />
      </Stack>
    </Split>
  );
}

const PAYS = w.WHOSE_MISTAKE;

/** One report, solved already (Web 7.13). */
export function ProblemPage({ work, problem: p }: { readonly work: Work; readonly problem: ProblemAnswer }) {
  const to = (page: string) => paths.shop(work.slug, page);
  const first = w.firstName(p.name);
  const { state } = p;
  const given = givenFrom(state);
  const lead = work.can.manager;
  const label = p.labelCents ? ` and a ${w.usd(p.labelCents)} label` : "";
  const from = p.paidOn ? `, from your ${w.monthDay(p.paidOn)} payout` : "";
  const cost =
    p.costCents === null
      ? null
      : p.pays !== "roastery"
        ? "Nothing"
        : given === "new_bag"
          ? `The new bag${label}${label ? from : ". Nothing else"}`
          : p.costCents > 0
            ? `${w.usd(p.costCents)}${from}`
            : "Nothing";
  return (
    <Split
      width={320}
      side={
        <Panel>
          <Stack gap={10}>
            <SmallTitle as="h2">What counts as yours</SmallTitle>
            <Muted as="p">
              Wrong coffee or grind, a missing, light or torn bag, an old roast date, a closed door during
              your own hours, an order that was not ready, a bag that went to somebody else, or two people
              with the same complaint about one roast.
            </Muted>
            <SmallTitle as="h2">What does not</SmallTitle>
            <Muted as="p">
              Taste, one bag that seemed burnt or stale, or a box the carrier lost or crushed. We pay for
              those. If it takes a new bag, we buy it from you at your full price.
            </Muted>
          </Stack>
        </Panel>
      }
    >
      <Stack gap={22}>
        {state.is === "settled" ? (
          <Note kind="calm" title={state.shopWasRight ? "You were right" : "We looked again"}>
            <span>
              {p.settledText ??
                (state.shopWasRight
                  ? "The money goes back with your next payout."
                  : "Our first decision stays. The reasons stand in the email.")}
            </span>
          </Note>
        ) : state.is === "disagreed" ? (
          <Note title="You disagreed">
            <span>
              {p.disagreedNote ? `${w.withDot(`“${p.disagreedNote}”`)} ` : ""}A person reads both sides again
              within {SECOND_LOOK_DAYS} working days, and writes to you.
            </span>
          </Note>
        ) : null}
        {given === "new_bag" && p.newBag ? (
          <Note kind="calm" title="We already solved it for the customer">
            <span>
              {p.newBag.roastOn
                ? `A new bag goes out from your ${w.day(p.newBag.roastOn, work.today)} roast. It is on your plan as ${p.newBag.number}.`
                : `A new bag stands under your orders as ${p.newBag.number}.`}
            </span>
            {p.newBag.mayTakeFromShelf ? (
              <div className="note__act">
                <FromShelf shop={work.slug} number={p.newBag.number} />
              </div>
            ) : null}
          </Note>
        ) : given === "refund" ? (
          <Note kind="calm" title="We already solved it for the customer">
            <span>
              {p.refundCents
                ? `${w.usd(p.refundCents)} went back to ${first}.`
                : `${first} got the money back.`}
            </span>
          </Note>
        ) : state.is === "with_us" || state.is === "we_call" ? (
          <Note title="One of us looks at it">
            <span>We write to you when there is something to do.</span>
          </Note>
        ) : state.is === "they_choose" ? (
          <Note title={`${w.problemAtShop(state)}.`}>
            <span>{w.THEY_CHOOSE}</span>
          </Note>
        ) : null}
        <Said work={work} problem={p} />
        <Facts
          rows={[
            isCostKnown(state) && p.pays && ["Whose mistake", PAYS[p.pays]],
            isCostKnown(state) && cost !== null && ["Cost to you", cost],
            state.is === "nothing" && ["Cost to you", "Nothing"],
            p.commissionBackCents
              ? ["Our commission on it", `${w.usd(p.commissionBackCents)}, comes back to you`]
              : null,
            p.mayAnswer && p.disagreeBy ? ["Disagree by", w.day(p.disagreeBy, work.today)] : null,
            p.agreedAt ? ["You agreed", w.dayAndTime(p.agreedAt, work.timeZone, work.today)] : null,
          ]}
        />
        {p.mayAnswer ? (
          <Row gap={10} wrap>
            <AgreeButton shop={work.slug} id={p.id} />
            {lead && p.disagreeBy ? (
              <ButtonLink look="second" to={to(`problems/${p.id}/disagree`)}>
                I disagree
              </ButtonLink>
            ) : null}
          </Row>
        ) : (
          <div>
            <ButtonLink look="second" to={to(`orders/${p.number}`)}>
              Open the order
            </ButtonLink>
          </div>
        )}
      </Stack>
    </Split>
  );
}
