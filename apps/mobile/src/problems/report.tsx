import {
  getReport,
  listCoffees,
  type Order,
  type Report,
  reportProblem,
  turnedUp,
} from "@eightblocks/contracts";
import { bagOf, goesToCard, REPORT_WAITS_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { Section, Strip } from "@eightblocks/phone/kit/section";
import { T } from "@eightblocks/phone/kit/text";
import { Timeline } from "@eightblocks/phone/kit/timeline";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useHere } from "../me/visitor";
import { renewOrders, useOrder } from "../orders/use-order";
import { zoneOf } from "../orders/words";
import { paths } from "../paths";
import { OneCoffee } from "../shop/coffee-grid";
import { Photos, usePhotos } from "./photos";
import { CallForHelp } from "./safety";
import { inReport } from "./use-report";

/** What became of a report (App 5.26, 5.37, 5.38, 5.40). */
export function ReportScreen() {
  const { number = "", id = "" } = useLocalSearchParams<{ number: string; id: string }>();
  const order = useOrder(number);
  const page = useAsk(getReport, { params: { number, id } }, { when: id !== "", every: 60, fresh: 5 });
  if (!order.data || !page.data)
    return (
      <Page home={paths.order(number)}>
        <Loaded of={order}>{() => <Loaded of={page}>{() => null}</Loaded>}</Loaded>
      </Page>
    );
  return w.say(PAGES, page.data.state, { order: order.data, report: page.data });
}

interface About {
  readonly order: Order;
  readonly report: Report;
}

type State = Report["state"];
const PAGES: w.Says<State, [About], ReactNode> = {
  tries_tip: (_, about) => <Tip {...about} />,
  needs_photo: (_, about) => <OnePhoto {...about} />,
  asks_shop: (now, about) => <WeRead {...about} now={now} />,
  with_us: (now, about) => <WeRead {...about} now={now} />,
  we_call: (_, about) => <WeCall {...about} />,
  // The page of the order asks them.
  they_choose: (_, { order: o }) => <Redirect href={paths.order(o.number)} />,
  solved: (now, about) =>
    about.report.newBag ? (
      <NewBag {...about} bag={about.report.newBag} at={now.at} />
    ) : (
      <MoneyComes {...about} isMoney={now.given === "refund"} />
    ),
  said_no: (now, about) => <Declined {...about} isFinal={!now.mayAskAgain} />,
  closed: (_, about) => <Closed {...about} />,
};

/** Every page about a report: back goes to the order, not to the form that was sent. */
function ReportPage({
  order: o,
  report: r,
  title,
  isEnd = false,
  footer,
  children,
}: About & {
  readonly title: string;
  /** It is solved, so the page has only one way on. */
  readonly isEnd?: boolean;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}) {
  const router = useRouter();
  const again = () => Promise.all([renew(getReport), renewOrders()]);
  return (
    <Page
      title={title}
      sub={isEnd ? undefined : `${o.number}, ${w.problemInText(r.kind)}`}
      leave={isEnd ? "none" : "back"}
      onLeave={() => router.dismissTo(paths.order(o.number))}
      footer={footer}
      onRefresh={again}
    >
      {children}
    </Page>
  );
}

function DoneButton({ order: o }: { readonly order: Order }) {
  const router = useRouter();
  return (
    <Button onPress={() => router.dismissTo(o.isGuest ? paths.order(o.number) : paths.orders)}>Done</Button>
  );
}
const at = (o: Order, moment: string): string => w.dayAndTime(moment, zoneOf(o), o.today);
const Says = ({ text }: { readonly text: string }) => (
  <T k="body" tone="soft">
    {text}
  </T>
);

/** "Sorted. A new bag is coming." */
function NewBag({
  order: o,
  report: r,
  bag: n,
  at: decidedAt,
}: About & { readonly bag: NonNullable<Report["newBag"]>; readonly at: string | null }) {
  const roast = n.roastOn ? w.day(n.roastOn, o.today) : null;
  const shop = w.shortShop(o.shop.name);
  const isPickup = o.get === "pickup";
  const isDone = bagOf(n.state) === "with_them";
  return (
    <ReportPage
      order={o}
      report={r}
      isEnd
      title={r.bags > 1 ? "Sorted. New bags are coming." : "Sorted. A new bag is coming."}
      footer={<DoneButton order={o} />}
    >
      <Says
        text={`${roast ? `${shop} roasts it on ${roast}. ` : ""}${
          ["not_here", "late"].includes(r.kind)
            ? "If the first box still turns up, it is yours."
            : "Keep the first bag, or give it to someone who can use it."
        }`}
      />
      <Timeline
        steps={[
          { name: "Reported", detail: at(o, r.at), state: "done" },
          {
            name: "Approved",
            detail: decidedAt ? at(o, decidedAt) : "Right away",
            state: "done",
          },
          { name: `New order ${n.number}`, detail: "Nothing to pay", state: "done" },
          {
            name: isPickup ? "Roasts" : "Roasts and ships",
            detail: roast ?? "You get a notice",
            state: bagOf(n.state) === "to_come" ? "next" : "done",
          },
          isPickup
            ? {
                name: "Ready",
                detail: n.pickupFrom ? at(o, n.pickupFrom) : "You get a notice",
                state: isDone ? "done" : "later",
              }
            : {
                name: "Arrives",
                detail: n.arrives ? w.days(n.arrives.from, n.arrives.until) : "You get a notice",
                state: isDone ? "done" : "later",
              },
        ]}
      />
      <Rows>
        <Row icon="bag" title="Open the new order" sub={n.number} to={paths.order(n.number)} />
      </Rows>
    </ReportPage>
  );
}

/** "$21.32 is on its way back." */
function MoneyComes({ order: o, report: r, isMoney }: About & { readonly isMoney: boolean }) {
  const keep =
    r.kind === "not_my_taste" || r.kind === "burnt_or_stale"
      ? " Keep the coffee, or give it to someone who likes it."
      : ["not_here", "late"].includes(r.kind)
        ? " If the box still turns up, it is yours."
        : ["shop_closed", "not_ready"].includes(r.kind)
          ? ""
          : " There is nothing to send back.";
  const closed = r.refund && !goesToCard(r.refund.state) ? r.refund : null;
  return (
    <ReportPage
      order={o}
      report={r}
      isEnd
      title={
        closed ? "Your card is closed." : isMoney ? `${w.usd(r.amountCents)} is on its way back.` : "Sorted."
      }
      footer={<DoneButton order={o} />}
    >
      {closed ? <Says text={w.whereRefundIs(closed, zoneOf(o), o.today)} /> : null}
      {isMoney && !closed ? (
        <Says text={`${w.sentence(w.toCard(o.payment.card))}, in ${w.BANK_TAKES}.${keep}`} />
      ) : null}
      {r.answer ? <Answer text={r.answer} /> : null}
      <Instead order={o} report={r} />
    </ReportPage>
  );
}

/** What one of us wrote. */
const Answer = ({ text }: { readonly text: string }) => (
  <Card gap={6}>
    <T k="body">{text}</T>
    <T k="note" tone="soft">
      Eight Blocks
    </T>
  </Card>
);

/** "Less bitter, from your roasters" */
function Instead({ order: o, report: r }: About) {
  const here = useHere();
  const page = useAsk(
    listCoffees,
    { query: { market: here?.market ?? o.shop.market, taste: r.suggest ?? "fruity_bright", count: 8 } },
    { when: r.suggest !== null },
  );
  const mine = o.items.map((i) => i.slug);
  const coffees = page.data?.coffees.filter((c) => !mine.includes(c.slug)).slice(0, 3) ?? [];
  if (!r.suggest || coffees.length === 0) return null;
  const title = w.INSTEAD[r.answers.off as keyof typeof w.INSTEAD] ?? "Closer to your taste";
  return (
    <Section title={title}>
      <Strip>
        {coffees.map((c) => (
          <OneCoffee key={c.id} coffee={c} today={o.today} width={166} />
        ))}
      </Strip>
    </Section>
  );
}

function Declined({ order: o, report: r, isFinal }: About & { readonly isFinal: boolean }) {
  const { before } = r.answers;
  return (
    <ReportPage
      order={o}
      report={r}
      title={w.saidNo(r.kind)}
      footer={
        <>
          <DoneButton order={o} />
          {isFinal ? null : (
            <Button kind="soft" to={paths.lookAgain(o.number, r.id)}>
              Ask us to look again
            </Button>
          )}
        </>
      }
    >
      <Says
        text={
          r.answer ??
          (before
            ? `We cover taste once per customer, and we did that on ${w.day(before, o.today)}.`
            : "What you told us does not fit our rules for a refund.")
        }
      />
      {isFinal ? (
        <T k="small" tone="soft">
          A person looked at it twice. This answer is final.
        </T>
      ) : null}
      <Instead order={o} report={r} />
    </ReportPage>
  );
}

function WeCall({ order: o, report: r }: About) {
  const shop = w.shortShop(o.shop.name);
  return (
    <ReportPage order={o} report={r} isEnd title="We call you today" footer={<DoneButton order={o} />}>
      <Says
        text={`Please keep the bag, closed. Nobody gets another one from this roast, and ${shop} knows.`}
      />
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
      <CallForHelp />
    </ReportPage>
  );
}

function Closed({ order: o, report: r }: About) {
  const isDiscount = r.kind === "discount_missing";
  return (
    <ReportPage
      order={o}
      report={r}
      title={isDiscount ? "Everything is as it should be" : "This one is closed"}
      footer={
        <>
          <DoneButton order={o} />
          <Button kind="soft" to={paths.problem(o.number)}>
            Something is still wrong
          </Button>
        </>
      }
    >
      <Says
        text={
          isDiscount
            ? `The discount is for a first order at a roaster, and you have ordered from ${w.shortShop(o.shop.name)} before.`
            : "If something is still wrong, tell us again."
        }
      />
    </ReportPage>
  );
}

/** One of us reads it, or the shop has to answer first (App 5.38). */
function WeRead({
  order: o,
  report: r,
  now,
}: About & { readonly now: Extract<State, { is: "asks_shop" | "with_us" }> }) {
  const router = useRouter();
  const { busy, wrong, run } = usePress();
  const shop = w.shortShop(o.shop.name);
  const isShopFirst = now.is === "asks_shop";
  const isSecond = now.is === "with_us" && now.isSecond;
  const until = at(o, now.answerBy);
  const mayTurnUp = ["not_here", "late", "given_to_someone_else", "missing_bag"].includes(r.kind);
  return (
    <ReportPage
      order={o}
      report={r}
      title={
        isShopFirst ? `We asked ${shop}` : isSecond ? "We look at it again" : "A person is looking at it"
      }
    >
      <Timeline
        steps={[
          { name: "You told us", detail: at(o, r.at), state: "done" },
          {
            name: isShopFirst
              ? `${shop} looks for it`
              : r.kind === "not_here" || r.kind === "late"
                ? "We ask USPS"
                : "We read it",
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
      <T tone="soft">
        {isShopFirst
          ? `They have until ${until} to answer. If they do not, you get ${w.newBags(r.bags)}.`
          : isSecond
            ? "Somebody reads all of it again, with what you added. You get a notice with the answer."
            : "Larger amounts, and a second or third report, are read by a person first. You get a notice with the answer."}
      </T>
      <Rows>
        <Row icon="talk" sign="green" title="Add something" to={paths.talk(o.number)} />
        {mayTurnUp ? (
          <Row
            icon="check"
            title="It turned up"
            busy={busy}
            onPress={() =>
              void run(async () => {
                await ask(turnedUp, { params: { number: o.number, id: r.id } });
                feel.done();
                await renewOrders();
                router.dismissTo(paths.order(o.number));
              })
            }
          />
        ) : null}
      </Rows>
      <Wrong>{wrong}</Wrong>
    </ReportPage>
  );
}

/** We cannot decide it without a picture. It goes on where it stopped. */
function OnePhoto({ order: o, report: r }: About) {
  const photos = usePhotos(`${o.number}/${r.id}`);
  const { busy, wrong, run } = usePress();
  const send = () =>
    void run(async (key) => {
      await ask(
        reportProblem,
        inReport(o, {
          kind: r.kind,
          item: r.itemId,
          bags: r.bags,
          wants: r.wants === "refund" ? "refund" : "new_bag",
          note: r.note,
          photos: photos.ids,
          answers: r.answers,
        }),
        { key },
      );
      feel.done();
      await Promise.all([renew(getReport), renewOrders()]);
    });
  return (
    <ReportPage
      order={o}
      report={r}
      title="One photo, please"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={send} busy={busy || photos.isSending} off={photos.count === 0}>
            Send
          </Button>
        </>
      }
    >
      <Says
        text={`With it we can sort this out in the same minute. Without one we close it after ${w.span(REPORT_WAITS_DAYS)}, and you can tell us again until ${
          r.kind === "old_date" ? "then" : `the ${w.count(o.promises.reportDays, "day")} are over`
        }.`}
      />
      <Photos
        number={o.number}
        about={photos.about}
        help="The label with the roast date is the most useful one."
      />
    </ReportPage>
  );
}

/** "Too sour? Try this once" (App 5.40) */
function Tip({ order: o, report: r }: About) {
  const router = useRouter();
  const item = o.items.find((i) => i.id === r.itemId) ?? o.items[0];
  const off = r.answers.off as keyof typeof w.OFF_WORDS | undefined;
  const tips = (r.answers.tips ?? "").split(",").filter(Boolean);
  const best = item?.best?.from ?? null;
  const early = best ? w.daysBetween(w.dayAt(r.at, zoneOf(o)), best) : 0;
  const until = o.gotItAt ? w.plusDays(w.dayAt(o.gotItAt, zoneOf(o)), o.promises.reportDays) : null;
  return (
    <Page
      title={`${off ? w.OFF_WORDS[off] : "Not right"}?\nTry this once`}
      sub={item ? `${w.shortCoffee(item.name)}, ${w.grind(item.grind)}` : undefined}
      onLeave={() => router.dismissTo(paths.order(o.number))}
      footer={
        item?.slug ? (
          <Button to={paths.brewCoffee(o.shop.slug, item.slug)}>Open the brew timer</Button>
        ) : undefined
      }
    >
      <Rows>
        {tips.map((key) => {
          const { title, text } = w.tip(key, {
            best: best ? w.monthDay(best) : null,
            openedEarly: early > 0 ? `${w.numberWord(early)} ${early === 1 ? "day" : "days"}` : null,
          });
          return <Row key={key} title={title} sub={text} />;
        })}
      </Rows>
      <Button
        kind="soft"
        to={paths.problemOf(o.number, "taste", { item: r.itemId ?? undefined, after: off })}
      >
        It is still not for me
      </Button>
      <T k="small" tone="soft">
        {`${until ? `You can come back until ${w.monthDay(until)}. ` : ""}The tip does not cost you your refund.`}
      </T>
    </Page>
  );
}
