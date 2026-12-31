import type { CoffeeCard, Order, Report } from "@eightblocks/contracts";
import { ButtonLink, Inline, Muted, Note, P, Section, Stack, Text, Timeline } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { Cards } from "../shop/cards";
import { toCard } from "./order-words";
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

/** What became of a report (Web 3.13, 3.25, 3.26, 3.30). */
export function ReportPage({
  order: o,
  report: r,
  instead,
}: {
  readonly order: Order;
  readonly report: Report;
  readonly instead?: Instead | null;
}) {
  const zone = o.shop.timeZone;
  const at = (m: string) => w.dayAndTime(m, zone, o.today);
  const shop = w.shortShop(o.shop.name);
  const about = `${o.number}, ${w.problemInText(r.kind)}`;
  const back = o.isGuest ? (
    <ButtonLink to={paths.order(o.number)} full="phone">
      Back to my order
    </ButtonLink>
  ) : (
    <ButtonLink to={paths.orders} full="phone">
      Back to my orders
    </ButtonLink>
  );
  const add = (
    <Muted as="p">
      Need to add something? <Inline to={paths.order(o.number, "talk")}>Write to us</Inline>
    </Muted>
  );

  if (r.status === "tip_given") return <Tip order={o} report={r} />;

  if (r.status === "waits_for_photo") {
    return (
      <Page>
        <Top small={about} title="One photo, please">
          With it we can sort this out in the same minute. Without one we close it after a week, and you can
          tell us again until{" "}
          {r.kind === "old_date" ? "then" : `the ${w.count(o.promises.reportDays, "day")} are over`}.
        </Top>
        <PhotoForReport order={o} report={r} />
      </Page>
    );
  }

  if (r.status === "approved" && r.newBag) {
    const n = r.newBag;
    const roast = n.roastOn ? w.day(n.roastOn, o.today) : null;
    const pickup = o.get === "pickup";
    return (
      <Page>
        <Top
          small={about}
          title={r.bags > 1 ? "Sorted. New bags are coming." : "Sorted. A new bag is coming."}
        >
          {roast ? `${shop} roasts it on ${roast}. ` : ""}
          {["not_here", "late"].includes(r.kind)
            ? "If the first box still turns up, it is yours."
            : "Keep the first bag, or give it to someone who can use it."}
        </Top>
        <Timeline
          steps={[
            { name: "Reported", detail: at(r.at), state: "done" },
            {
              name: "Approved",
              detail: r.byItself || !r.decidedAt ? "Right away" : at(r.decidedAt),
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
              name: pickup ? "Roasts" : "Roasts and ships",
              detail: roast ?? "We write to you",
              state: ["placed", "scheduled"].includes(n.status) ? "next" : "done",
            },
            pickup
              ? {
                  name: "Ready",
                  detail: n.pickupFrom ? at(n.pickupFrom) : "We write to you",
                  state: n.status === "fulfilled" ? "done" : "later",
                }
              : {
                  name: "Arrives",
                  detail: n.arrives ? w.days(n.arrives.from, n.arrives.until) : "We write to you",
                  state: n.status === "fulfilled" ? "done" : "later",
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
        {add}
      </Page>
    );
  }

  if (r.status === "approved") {
    const amount = w.usd(r.amountCents);
    const keep =
      r.kind === "not_my_taste" || r.kind === "burnt_or_stale"
        ? " Keep the coffee, or give it to someone who likes it."
        : ["not_here", "late"].includes(r.kind)
          ? " If the box still turns up, it is yours."
          : ["shop_closed", "not_ready"].includes(r.kind)
            ? ""
            : " There is nothing to send back.";
    return (
      <Stack gap={[40, 64]}>
        <div className="narrow">
          <Stack gap={[28, 44]}>
            <Top small={about} title={r.amountCents > 0 ? `${amount} is on its way back` : "Sorted"}>
              {r.amountCents > 0 ? `${w.sentence(toCard(o.payment.card))}, in 5 to 10 days.${keep}` : ""}
            </Top>
            {r.answer ? <Answer text={r.answer} /> : null}
            <Buttons>{back}</Buttons>
          </Stack>
        </div>
        {instead && instead.coffees.length > 0 ? (
          <Section title={instead.title} more={{ label: "See all", to: instead.all }}>
            <Cards coffees={instead.coffees} market={instead.market} today={o.today} cols={3} slide />
          </Section>
        ) : null}
      </Stack>
    );
  }

  if (r.status === "declined") {
    const final = !r.mayAskAgain;
    const before = r.answers.before;
    return (
      <Page>
        <Top small={about} title="We cannot refund this one">
          {r.answer ??
            (before
              ? `We cover taste once per customer, and we did that on ${w.day(before, o.today)}.`
              : "What you told us does not fit our rules for a refund.")}
        </Top>
        {instead?.coffees[0] ? (
          <P>
            From what you told us,{" "}
            <Inline to={paths.coffee(instead.market, instead.coffees[0].shop.slug, instead.coffees[0].slug)}>
              {instead.coffees[0].name}
            </Inline>{" "}
            may suit you better.
          </P>
        ) : null}
        <Buttons>
          {back}
          {final ? null : (
            <ButtonLink to={paths.order(o.number, `report/${r.id}/again`)} look="second" full="phone">
              Ask us to look again
            </ButtonLink>
          )}
        </Buttons>
        {final ? <Muted as="p">A person looked at it twice. This answer is final.</Muted> : null}
      </Page>
    );
  }

  if (r.status === "calling") {
    return (
      <Page>
        <Top small={about} title="We call you today">
          Please keep the bag, closed. Nobody gets another one from this roast, and {shop} knows.
        </Top>
        <Timeline
          steps={[
            { name: "You told us", detail: at(r.at), state: "done" },
            { name: "The batch is off sale", detail: "Right away", state: "done" },
            ...(r.refund
              ? [
                  {
                    name: `${w.usd(r.refund.amountCents)} goes back`,
                    detail: w.sentence(toCard(o.payment.card)),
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
        <Buttons>{back}</Buttons>
      </Page>
    );
  }

  if (r.status === "closed") {
    return (
      <Page>
        <Top
          small={about}
          title={r.kind === "discount_missing" ? "Everything is as it should be" : "This one is closed"}
        >
          {r.kind === "discount_missing"
            ? `The discount is for a first order at a roaster, and you have ordered from ${shop} before.`
            : "If something is still wrong, tell us again."}
        </Top>
        <Buttons>
          {back}
          <ButtonLink to={paths.order(o.number, "problem")} look="second" full="phone">
            Something is still wrong
          </ButtonLink>
        </Buttons>
      </Page>
    );
  }

  // One of us reads it, or the shop has to answer first.
  const shopFirst = r.status === "waits_for_shop";
  const second = r.status === "second_look";
  const until = shopFirst ? r.shopAnswersBy : r.answerBy;
  return (
    <Page>
      <Top
        small={about}
        title={shopFirst ? `We asked ${shop}` : second ? "We look at it again" : "A person is looking at it"}
      >
        {shopFirst
          ? `They have until ${until ? at(until) : "tomorrow"} to answer. If they do not, you get ${w.newBags(r.bags)}.`
          : second
            ? "Somebody reads all of it again, with what you added. We email you the answer."
            : "Larger amounts, and a second or third report, are read by a person first. We email you the answer."}
      </Top>
      <Timeline
        steps={[
          { name: "You told us", detail: at(r.at), state: "done" },
          {
            name: shopFirst
              ? `${shop} looks for it`
              : r.kind === "not_here" || r.kind === "late"
                ? "We ask USPS"
                : "We read it",
            detail: until ? `Until ${at(until)}` : "Today",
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
        {back}
        {["not_here", "late", "given_to_someone_else", "missing_bag"].includes(r.kind) ? (
          <TurnedUp order={o} id={r.id} />
        ) : null}
      </Buttons>
      {add}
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
