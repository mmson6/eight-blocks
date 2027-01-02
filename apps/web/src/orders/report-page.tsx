import type { CoffeeCard, Order, Report } from "@eightblocks/contracts";
import { bagOf, goesToCard, REPORT_WAITS_DAYS } from "@eightblocks/core/live";
import { ButtonLink, Inline, Muted, Note, P, Section, Stack, Text, Timeline } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { Cards } from "../shop/cards";
import { PhotoForReport, TurnedUp } from "./report-actions";
import { nameOf, Top } from "./top";

export interface Instead {
  readonly title: string;
  readonly coffees: readonly CoffeeCard[];
  readonly market: string;
  readonly all: string;
}

const Page = ({ children }: { readonly children: ReactNode }) => (
  <div className="narrow">
    <Stack gap={[28, 44]}>{children}</Stack>
  </div>
);

const Buttons = ({ children }: { readonly children: ReactNode }) => (
  <div className="row row--wrap" style={{ gap: 12 }}>
    {children}
  </div>
);

interface Props {
  readonly order: Order;
  readonly report: Report;
  readonly instead?: Instead | null;
}

type State = Report["state"];
const PAGES: w.Says<State, [Props], ReactNode> = {
  tries_tip: (_, props) => <Tip {...props} />,
  needs_photo: (_, props) => <OnePhoto {...props} />,
  asks_shop: (now, props) => <SomebodyReadsIt {...props} now={now} />,
  with_us: (now, props) => <SomebodyReadsIt {...props} now={now} />,
  we_call: (_, props) => <WeCall {...props} />,
  // The page of the order asks them.
  they_choose: () => null,
  solved: (now, props) =>
    props.report.newBag ? (
      <NewBagComes {...props} bag={props.report.newBag} at={now.at} />
    ) : (
      <MoneyGoesBack {...props} isMoney={now.given === "refund"} />
    ),
  said_no: (now, props) => <SaidNo {...props} mayAskAgain={now.mayAskAgain} />,
  closed: (_, props) => <IsClosed {...props} />,
};
/** What became of a report (Web 3.13, 3.25, 3.26, 3.30). */
export const ReportPage = (props: Props) => w.say(PAGES, props.report.state, props);

const about = ({ order, report }: Props): string => `${order.number}, ${w.problemInText(report.kind)}`;
const at = (o: Order, moment: string): string => w.dayAndTime(moment, o.shop.timeZone, o.today);
/** Nobody knows whether the first box still comes. */
const mayTurnUp = (r: Report): boolean => r.kind === "not_here" || r.kind === "late";

const Back = ({ order: o }: Props) => (
  <ButtonLink to={o.isGuest ? paths.order(o.number) : paths.orders} full="phone">
    {o.isGuest ? "Back to my order" : "Back to my orders"}
  </ButtonLink>
);
const AddSomething = ({ order: o }: Props) => (
  <Muted as="p">
    Need to add something? <Inline to={paths.order(o.number, "talk")}>Write to us</Inline>
  </Muted>
);

const OnePhoto = (props: Props) => (
  <Page>
    <Top small={about(props)} title="One photo, please">
      With it we can sort this out in the same minute. Without one we close it after{" "}
      {w.span(REPORT_WAITS_DAYS)}, and you can tell us again until{" "}
      {props.report.kind === "old_date"
        ? "then"
        : `the ${w.count(props.order.promises.reportDays, "day")} are over`}
      .
    </Top>
    <PhotoForReport order={props.order} report={props.report} />
  </Page>
);

function NewBagComes({
  bag: n,
  at: decidedAt,
  ...props
}: Props & { readonly bag: NonNullable<Report["newBag"]>; readonly at: string | null }) {
  const { order: o, report: r } = props;
  const roast = n.roastOn ? w.day(n.roastOn, o.today) : null;
  const isPickup = o.get === "pickup";
  const comes = isPickup
    ? n.pickupFrom && at(o, n.pickupFrom)
    : n.arrives && w.days(n.arrives.from, n.arrives.until);
  return (
    <Page>
      <Top
        small={about(props)}
        title={r.bags > 1 ? "Sorted. New bags are coming." : "Sorted. A new bag is coming."}
      >
        {roast ? `${w.shortShop(o.shop.name)} roasts it on ${roast}. ` : ""}
        {mayTurnUp(r)
          ? "If the first box still turns up, it is yours."
          : "Keep the first bag, or give it to someone who can use it."}
      </Top>
      <Timeline
        steps={[
          { name: "Reported", detail: at(o, r.at), state: "done" },
          {
            name: "Approved",
            detail: decidedAt ? at(o, decidedAt) : "Right away",
            state: "done",
          },
          {
            name: (
              <>
                New order <Inline to={paths.order(n.number)}>{n.number}</Inline>
              </>
            ),
            detail: "Nothing to pay",
            state: "done",
          },
          {
            name: isPickup ? "Roasts" : "Roasts and ships",
            detail: roast ?? "We write to you",
            state: bagOf(n.state) === "to_come" ? "next" : "done",
          },
          {
            name: isPickup ? "Ready" : "Arrives",
            detail: comes ?? "We write to you",
            state: bagOf(n.state) === "with_them" ? "done" : "later",
          },
        ]}
      />
      <Buttons>
        <ButtonLink to={paths.order(n.number)} full="phone">
          Open the new order
        </ButtonLink>
        <ButtonLink to={o.isGuest ? paths.order(o.number) : paths.orders} look="second" full="phone">
          {o.isGuest ? "Back to the first one" : "Back to my orders"}
        </ButtonLink>
      </Buttons>
      <AddSomething {...props} />
    </Page>
  );
}

/** What becomes of the bag itself. */
function theBag(r: Report): string {
  if (r.kind === "not_my_taste" || r.kind === "burnt_or_stale")
    return " Keep the coffee, or give it to someone who likes it.";
  if (mayTurnUp(r)) return " If the box still turns up, it is yours.";
  return r.kind === "shop_closed" || r.kind === "not_ready" ? "" : " There is nothing to send back.";
}
function MoneyGoesBack({ isMoney, ...props }: Props & { readonly isMoney: boolean }) {
  const { order: o, report: r, instead } = props;
  return (
    <Stack gap={[40, 64]}>
      <Page>
        {r.refund && !goesToCard(r.refund.state) ? (
          <Top small={about(props)} title="Your card is closed">
            {w.whereRefundIs(r.refund, o.shop.timeZone, o.today)}
          </Top>
        ) : isMoney ? (
          <Top small={about(props)} title={`${w.usd(r.amountCents)} is on its way back`}>
            {`${w.sentence(w.toCard(o.payment.card))}, in ${w.BANK_TAKES}.${theBag(r)}`}
          </Top>
        ) : (
          <Top small={about(props)} title="Sorted" />
        )}
        {r.answer ? <Answer text={r.answer} /> : null}
        <Buttons>
          <Back {...props} />
        </Buttons>
      </Page>
      {instead && instead.coffees.length > 0 ? (
        <Section title={instead.title} more={{ label: "See all", to: instead.all }}>
          <Cards coffees={instead.coffees} market={instead.market} today={o.today} cols={3} slide />
        </Section>
      ) : null}
    </Stack>
  );
}

function SaidNo({ mayAskAgain, ...props }: Props & { readonly mayAskAgain: boolean }) {
  const { order: o, report: r, instead } = props;
  const { before } = r.answers;
  const another = instead?.coffees[0];
  return (
    <Page>
      <Top small={about(props)} title={w.saidNo(r.kind)}>
        {r.answer ??
          (before
            ? `We cover taste once per customer, and we did that on ${w.day(before, o.today)}.`
            : "What you told us does not fit our rules for a refund.")}
      </Top>
      {instead && another ? (
        <P>
          From what you told us,{" "}
          <Inline to={paths.coffee(instead.market, another.shop.slug, another.slug)}>{another.name}</Inline>{" "}
          may suit you better.
        </P>
      ) : null}
      <Buttons>
        <Back {...props} />
        {mayAskAgain ? (
          <ButtonLink to={paths.order(o.number, `report/${r.id}/again`)} look="second" full="phone">
            Ask us to look again
          </ButtonLink>
        ) : null}
      </Buttons>
      {mayAskAgain ? null : <Muted as="p">A person looked at it twice. This answer is final.</Muted>}
    </Page>
  );
}

function WeCall(props: Props) {
  const { order: o, report: r } = props;
  return (
    <Page>
      <Top small={about(props)} title="We call you today">
        Please keep the bag, closed. Nobody gets another one from this roast, and {w.shortShop(o.shop.name)}{" "}
        knows.
      </Top>
      <Timeline
        steps={[
          { name: "You told us", detail: at(o, r.at), state: "done" },
          { name: "The batch is off sale", detail: "Right away", state: "done" },
          ...(r.refund
            ? [
                {
                  name: `${w.usd(r.refund.amountCents)} goes back`,
                  detail: w.sentence(w.toCard(o.payment.card)),
                  state: "done" as const,
                },
              ]
            : []),
          { name: "A person calls you", detail: "Today", state: "next" },
        ]}
      />
      <Note kind="bad" title="If someone is not well" live={false}>
        <span>
          Call a doctor or Poison Control, <Inline to="tel:+18002221222">1-800-222-1222</Inline>, day and
          night. In an emergency call <Inline to="tel:911">911</Inline>.
        </span>
      </Note>
      <Buttons>
        <Back {...props} />
      </Buttons>
    </Page>
  );
}

function IsClosed(props: Props) {
  const { order: o, report: r } = props;
  const [title, text] =
    r.kind === "discount_missing"
      ? [
          "Everything is as it should be",
          `The discount is for a first order at a roaster, and you have ordered from ${w.shortShop(o.shop.name)} before.`,
        ]
      : ["This one is closed", "If something is still wrong, tell us again."];
  return (
    <Page>
      <Top small={about(props)} title={title ?? ""}>
        {text}
      </Top>
      <Buttons>
        <Back {...props} />
        <ButtonLink to={paths.order(o.number, "problem")} look="second" full="phone">
          Something is still wrong
        </ButtonLink>
      </Buttons>
    </Page>
  );
}

/** One of us reads it, or the shop has to answer first. */
function SomebodyReadsIt({
  now,
  ...props
}: Props & { readonly now: Extract<State, { is: "asks_shop" | "with_us" }> }) {
  const { order: o, report: r } = props;
  const shop = w.shortShop(o.shop.name);
  const isAtShop = now.is === "asks_shop";
  const until = at(o, now.answerBy);
  const [title, text] = isAtShop
    ? [
        `We asked ${shop}`,
        `They have until ${until} to answer. If they do not, you get ${w.newBags(r.bags)}.`,
      ]
    : now.isSecond
      ? [
          "We look at it again",
          "Somebody reads all of it again, with what you added. We email you the answer.",
        ]
      : [
          "A person is looking at it",
          "Larger amounts, and a second or third report, are read by a person first. We email you the answer.",
        ];
  return (
    <Page>
      <Top small={about(props)} title={title ?? ""}>
        {text}
      </Top>
      <Timeline
        steps={[
          { name: "You told us", detail: at(o, r.at), state: "done" },
          {
            name: isAtShop ? `${shop} looks for it` : mayTurnUp(r) ? "We ask USPS" : "We read it",
            detail: `Until ${until}`,
            state: "next",
          },
          {
            name: "We write to you",
            detail:
              r.amountCents > 0
                ? `${w.sentence(w.newBags(r.bags))}, or ${w.usd(r.amountCents)} back`
                : "With the answer",
            state: "later",
          },
        ]}
      />
      <Buttons>
        <Back {...props} />
        {mayTurnUp(r) || r.kind === "given_to_someone_else" || r.kind === "missing_bag" ? (
          <TurnedUp order={o} id={r.id} />
        ) : null}
      </Buttons>
      <AddSomething {...props} />
    </Page>
  );
}

const Answer = ({ text }: { readonly text: string }) => (
  <blockquote className="said">
    <Text as="p" size={[17, 18]}>
      {text}
    </Text>
    <Muted as="footer" size={14}>
      Eight Blocks
    </Muted>
  </blockquote>
);

/** "Too sour? Try this once" (Web 3.30) */
function Tip({ order: o, report: r }: { readonly order: Order; readonly report: Report }) {
  const item = o.items.find((i) => i.id === r.itemId) ?? o.items[0];
  const off = (r.answers.off ?? "") as keyof typeof w.OFF_WORDS;
  const tips = (r.answers.tips ?? "").split(",").filter(Boolean);
  const best = item?.best?.from ?? null;
  const early = best
    ? Math.round((Date.parse(best) - Date.parse(w.dayAt(r.at, o.shop.timeZone))) / 86_400_000)
    : 0;
  const until = o.gotItAt
    ? new Date(Date.parse(w.dayAt(o.gotItAt, o.shop.timeZone)) + 14 * 86_400_000).toISOString().slice(0, 10)
    : null;
  return (
    <Page>
      <Top
        small={`${item?.name ?? ""}, ${w.grind(item?.grind ?? "whole_bean")}`}
        title={`${w.OFF_WORDS[off] ?? "Not right"}? Try this once`}
      />
      <ol className="hints">
        {tips.map((key, i) => {
          const tip = w.tip(key, {
            best: best ? w.monthDay(best) : null,
            openedEarly: early > 0 ? `${w.numberWord(early)} ${early === 1 ? "day" : "days"}` : null,
          });
          return (
            <li key={key}>
              <span className="hints__n" aria-hidden="true">
                {i + 1}
              </span>
              <Stack gap={2}>
                <Text strong size={17}>
                  {tip.title}
                </Text>
                <Muted size={16}>{tip.text}</Muted>
              </Stack>
            </li>
          );
        })}
      </ol>
      <div className="row row--wrap" style={{ gap: 12 }}>
        <ButtonLink to={paths.order(o.number)} full="phone">
          I will try it
        </ButtonLink>
        <ButtonLink
          to={paths.order(o.number, "problem/taste", { ...(r.itemId ? { item: r.itemId } : {}), after: off })}
          look="second"
          full="phone"
        >
          It is still not for me
        </ButtonLink>
      </div>
      <Muted as="p">
        {until ? `You can come back until ${w.monthDay(until)}. ` : ""}The tip does not cost you your refund.
      </Muted>
    </Page>
  );
}

export { nameOf };
