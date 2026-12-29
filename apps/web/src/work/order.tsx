import type { ShopOrder, Work } from "@eightblocks/contracts";
import {
  ButtonLink,
  Figure,
  Inline,
  Lined,
  Money,
  Muted,
  Note,
  Panel,
  Photo,
  Row,
  SmallTitle,
  Split,
  Stack,
  State,
  type Step,
  Text,
  Timeline,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { CancelLabel, FromShelf, ItIsReady, RoastTest, UndoHandOver } from "./buttons";
import { CannotMake } from "./cannot-make";
import { type BagsToHandOver, HandOver } from "./hand-over";
import { BagIsWrong, HideName, StillHere } from "./what-happened";

export const orderSub = (o: ShopOrder): string =>
  [
    o.number,
    o.get === "pickup" ? "pickup" : o.gift?.waits ? "no address yet" : `ship to ${o.town ?? "them"}`,
    o.isTest ? "test order" : null,
    o.gift ? `a gift from ${w.firstName(o.gift.from)}` : null,
    o.regular ? w.everyWeeks(o.regular) : null,
    o.replaces ? `a new bag for ${o.replaces}` : null,
  ]
    .filter(Boolean)
    .join(", ");

export const forCounter = (o: ShopOrder): BagsToHandOver => ({
  number: o.number,
  name: w.shortName(o.name),
  coffees: o.items.map((i) => `${i.name}, ${i.size}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`).join("; "),
  detail: [
    [...new Set(o.items.map((i) => w.sentence(w.grind(i.grind))))].join(" and "),
    o.roastedOn ? `roasted ${w.day(o.roastedOn, o.today)}` : null,
  ]
    .filter(Boolean)
    .join(", "),
  alsoCalled: o.sameName,
});

/** One order as the shop sees it (Web 7.8), also when its box came back (7.20). */
export function ShopOrderPage({
  work,
  order: o,
  code,
}: {
  readonly work: Work;
  readonly order: ShopOrder;
  /** From the code on the customer's screen. */
  readonly code?: string | undefined;
}) {
  const to = (page: string, query = {}) => paths.shop(work.slug, page, query);
  const first = customerOf(o);
  return (
    <Split
      width={360}
      gap={[22, 48]}
      side={
        <Stack gap={16}>
          {o.money ? <Receive order={o} /> : null}
          <Lined as="section">
            <Stack gap={10}>
              <SmallTitle as="h2">Customer</SmallTitle>
              <Text size={15}>
                {o.gift ? o.customer.name : o.name}
                {o.isTest
                  ? ", you"
                  : `, ${o.customer.isNew ? "new" : "came before"}, ${o.customer.broughtBy === "platform" ? "from Eight Blocks" : "yours"}`}
              </Text>
              {o.customer.email ? (
                <Text size={15}>
                  <Inline to={`mailto:${o.customer.email}`}>{o.customer.email}</Inline>
                </Text>
              ) : (
                <Muted as="p" size={14}>
                  We keep the contact details of customers we bring. Ask us and we pass on a message.
                </Muted>
              )}
              {o.emailFails ? (
                <Text as="p" size={14} tone="warning">
                  Their email does not work. Please tell them at the counter.
                </Text>
              ) : null}
              {o.typedName ? (
                <Muted as="p" size={14}>
                  They write it {o.typedName}. On the bag stands {o.called}, so that everybody can read it.
                </Muted>
              ) : null}
              <div>
                <ButtonLink look="second" small to={to(`orders/${o.number}/message`)}>
                  Send a message
                </ButtonLink>
              </div>
              {o.isTest || o.gift ? null : <HideName shop={work.slug} order={o} />}
            </Stack>
          </Lined>
          {o.can.includes("cannot_make") ? (
            <CannotMake shop={work.slug} timeZone={work.timeZone} order={o} />
          ) : null}
        </Stack>
      }
    >
      <Stack gap={[20, 28]}>
        {o.problems
          .filter((p) => !["closed", "declined"].includes(p.status))
          .map((p) => (
            <Note
              key={p.id}
              kind={p.status === "waits_for_shop" ? "look" : "calm"}
              title={w.PROBLEMS_AT_SHOP[p.kind] ?? w.problem(p.kind)}
            >
              <span>
                {p.status === "waits_for_shop"
                  ? "This waits for your answer. "
                  : "The customer has an answer already. "}
                <Inline to={to(`problems/${p.id}`)}>Look at it</Inline>
              </span>
            </Note>
          ))}
        <Told work={work} order={o} />
        <Where work={work} order={o} code={code} />
        <Stack gap={10} as="section">
          <Title>Pack</Title>
          {o.items.map((i) => (
            <Row key={i.id} gap={14}>
              <Photo photo={i.photo} name={i.name} height={84} width={68} decorative />
              <Stack className="grow">
                <strong>{i.name}</strong>
                <Muted>
                  {i.size}, {w.grind(i.grind)}, {w.count(i.quantity, "bag")}
                </Muted>
                {i.stopped ? <State tone="bad">This batch is stopped</State> : null}
              </Stack>
              <strong className="num">{o.replaces ? "" : w.usd(i.cents)}</strong>
            </Row>
          ))}
        </Stack>
        {o.gift && !["cancelled", "refunded"].includes(o.status) ? <TheGift work={work} order={o} /> : null}
        {o.newBags.length > 0 ? (
          <Text as="p" size={15}>
            A new bag for it:{" "}
            {o.newBags.map((n) => (
              <Inline key={n} to={to(`orders/${n}`)}>
                {n}
              </Inline>
            ))}
          </Text>
        ) : null}
        <Stack gap={8} as="section">
          <Title>History</Title>
          <Timeline steps={history(o, work.timeZone)} />
        </Stack>
        {o.talk.length > 0 ? (
          <Stack gap={8} as="section">
            <Title>Messages</Title>
            <ul className="rows">
              {o.talk.map((t) => (
                <li key={t.at}>
                  <Stack gap={2} className="grow">
                    <Text>{w.talkLine(t.body, "you")}</Text>
                    <Muted size={14}>
                      {t.author === "roastery" ? "You" : t.author === "customer" ? first : "Eight Blocks"},{" "}
                      {w.dayAndTime(t.at, work.timeZone, o.today)}
                    </Muted>
                  </Stack>
                </li>
              ))}
            </ul>
          </Stack>
        ) : null}
      </Stack>
    </Split>
  );
}

/** What whoever stands behind the counter has to know before anything else (roasters 3.21). */
function Told({ work, order: o }: { readonly work: Work; readonly order: ShopOrder }) {
  if (["cancelled", "refunded"].includes(o.status)) return null;
  const isOver = ["fulfilled", "shipped"].includes(o.status);
  const lines = [
    o.atBankSince
      ? `They asked their bank for the money ${w.when(w.dayAt(o.atBankSince, work.timeZone), o.today)}. We answer the bank, and you have nothing to do.`
      : null,
    o.friend && !isOver ? `Somebody else picks it up. They say “${o.called}”, and they have the code.` : null,
    o.newTime && o.pickupFrom && ["placed", "scheduled", "roasted"].includes(o.status)
      ? `You told them that it is ready ${w.dayAndTime(o.pickupFrom, work.timeZone, o.today)}.`
      : null,
    o.neighbor && o.status === "ready"
      ? `${o.neighbor.name} picked up at ${w.time(o.neighbor.at, work.timeZone)}. That is the name next to it on the shelf, if you cannot find it.`
      : null,
  ].filter((line) => line !== null);
  if (lines.length === 0) return null;
  return (
    <Note live={false}>
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </Note>
  );
}

/** Who gets our emails about it. A gift stands on the lists with the name of whoever drinks it. */
const customerOf = (o: ShopOrder): string => w.firstName(o.gift ? o.customer.name : o.name);

/** A gift (Web 12.9): whose it is, and what goes with it. */
function TheGift({ work, order: o }: { readonly work: Work; readonly order: ShopOrder }) {
  const { gift: g } = o;
  if (!g) return null;
  const them = w.firstName(g.to);
  return (
    <Panel as="section">
      <Stack gap={12}>
        <Stack gap={4}>
          <SmallTitle as="h2">
            A gift from {g.from} for {g.to}
          </SmallTitle>
          <Text size={15}>
            {g.waits
              ? `We asked ${them} where it goes. Once we know, you can print the card for the box here.`
              : "Put the card in the box, and nothing with a price."}
          </Text>
          {g.note ? <Muted size={15}>“{g.note}”</Muted> : null}
        </Stack>
        {g.waits ? null : (
          <div>
            <ButtonLink look="second" small to={paths.shop(work.slug, "cards", { order: o.number })}>
              Print the card
            </ButtonLink>
          </div>
        )}
      </Stack>
    </Panel>
  );
}

const Card = ({
  state,
  day,
  text,
  children,
}: {
  readonly state: string;
  readonly day: string;
  readonly text?: ReactNode;
  readonly children?: ReactNode;
}) => (
  <Panel as="section">
    <Stack gap={14}>
      <Stack gap={6}>
        <Text strong tone="accent" size={14}>
          {state}
        </Text>
        <Figure size={28}>{day}</Figure>
        {text ? <Text size={15}>{text}</Text> : null}
      </Stack>
      {children ? <div className="bar__actions">{children}</div> : null}
    </Stack>
  </Panel>
);

/** Where it stands, and the one thing to do now. */
function Where({
  work,
  order: o,
  code,
}: {
  readonly work: Work;
  readonly order: ShopOrder;
  readonly code?: string | undefined;
}) {
  const zone = work.timeZone;
  const to = (page: string) => paths.shop(work.slug, page);
  const day = (on: string) => w.day(on, o.today);
  const at = (moment: string) => w.dayAndTime(moment, zone, o.today);
  const first = customerOf(o);
  const give = o.can.includes("hand_over") ? (
    <HandOver
      shop={work.slug}
      order={forCounter(o)}
      needsCode={o.needsCode}
      look={o.status === "ready" || o.status === "expired" ? "main" : "second"}
      small={false}
      full="phone"
      code={code}
      open={code !== undefined}
    />
  ) : null;
  const bagIsWrong =
    o.can.includes("bag_wrong") && !o.isTest ? <BagIsWrong shop={work.slug} order={o} /> : null;
  const ready = o.can.includes("mark_ready") ? <ItIsReady shop={work.slug} number={o.number} /> : null;
  const label = o.can.includes("print_label") ? (
    <ButtonLink to={to("labels")} full="phone">
      {o.asks?.chosen === "ship" ? "Print the new label" : "Print the label"}
    </ButtonLink>
  ) : null;

  if (o.items.every((i) => i.stopped) && !["cancelled", "refunded"].includes(o.status)) {
    return (
      <Note kind="bad" title="This batch is stopped">
        <span>
          {["fulfilled", "shipped"].includes(o.status)
            ? `${first} knows about it and chooses a new bag or the money.`
            : `Please do not hand it over and do not ship it. ${first} chooses a new bag or the money.`}
        </span>
      </Note>
    );
  }
  if (o.asks && o.asks.chosen === null && o.box?.status !== "returned") {
    return (
      <Card
        state={`We asked ${first} what to do`}
        day={`Answer by ${w.deadline(o.asks.answerBy, zone, o.today)}`}
        text={
          {
            moved: "They may take the money instead of the new day. Without an answer the new day counts.",
            cannot_make:
              "They pick the next roast, another coffee, or the money. Without an answer the money goes back.",
            returned: "The box is on its way back to you. They say whether it goes out again.",
            shop_closed: `They stood before a closed door. They pick ${w.moreDays(work.promises.closedDays)}, a box, or the money.`,
            not_ready: "They wait, or take the money back.",
            late: "The box is late. They pick the money, a new bag, or to wait.",
          }[o.asks.kind]
        }
      >
        {ready}
        {give}
      </Card>
    );
  }
  if (o.gift?.waits && o.status === "placed") {
    return (
      <Card
        state="A gift that waits for an address"
        day={o.roastOn ? day(o.roastOn) : "Not in a roast yet"}
        text={`Please do not roast for it yet. It is in this roast if ${w.firstName(o.gift.to)} says where it goes before orders close. Otherwise it moves to the next one by itself.`}
      />
    );
  }
  switch (o.status) {
    case "placed":
    case "scheduled":
      if (o.roastOn) {
        const late = o.roastOn < o.today;
        return (
          <Card
            state={late ? "Late" : o.roastOn === o.today ? "In today’s roast" : "In the next roast"}
            day={day(o.roastOn)}
            text={
              late
                ? "Was it roasted? Then press the button on the roast plan. If not, choose a new day there."
                : o.get === "pickup"
                  ? o.pickupFrom
                    ? `Pickup from ${at(o.pickupFrom)}`
                    : undefined
                  : o.leavesOn
                    ? `The box leaves on ${day(o.leavesOn)}`
                    : undefined
            }
          >
            {o.can.includes("roast_test") ? (
              <RoastTest shop={work.slug} number={o.number} />
            ) : (
              <ButtonLink look={late ? "main" : "second"} small to={to(`roasts/${o.roastOn}`)}>
                Roast plan
              </ButtonLink>
            )}
            {o.can.includes("from_shelf") ? <FromShelf shop={work.slug} number={o.number} /> : null}
          </Card>
        );
      }
      return (
        <Card
          state="From your shelf"
          day={o.get === "pickup" ? "Set it aside today" : "Goes out today"}
          text={
            o.get === "pickup"
              ? `${first} gets an email the moment you say that it is ready.`
              : `${first} gets a tracking link when USPS scans the box.`
          }
        >
          {ready}
          {label}
          {give}
        </Card>
      );
    case "roasted":
      if (o.box?.status === "returned") return <CameBack work={work} order={o} label={label} ready={ready} />;
      return (
        <Card
          state={
            o.get === "pickup" ? "Roasted. Set it aside" : o.box ? "The label is printed" : "Ready to ship"
          }
          day={o.roastedOn ? `Roasted ${day(o.roastedOn)}` : "Roasted"}
          text={
            o.get === "pickup"
              ? `${first} gets an email the moment you say that it is ready.`
              : o.box
                ? "Drop it off, or put it out with the mail. Customers hear it when USPS scans the box."
                : "One padded mailer or box, and the label goes on it."
          }
        >
          {ready}
          {label}
          {give}
          {o.can.includes("cancel_label") ? <CancelLabel shop={work.slug} number={o.number} /> : null}
        </Card>
      );
    case "ready":
      return (
        <Card
          state="Waiting for pickup"
          day={o.holdUntil ? `Until ${day(o.holdUntil)}` : "It is at the counter"}
          text={o.readyAt ? `Ready since ${at(o.readyAt)}` : undefined}
        >
          {give}
          {bagIsWrong}
        </Card>
      );
    case "shipped":
      return (
        <Card
          state={o.box?.status === "returning" ? "On its way back to you" : "On its way"}
          day={o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "With USPS"}
          text={o.box?.news}
        >
          {o.box?.tracking ? (
            <ButtonLink look="second" small to={w.tracking(o.box.tracking)} outside>
              Track with USPS
            </ButtonLink>
          ) : null}
        </Card>
      );
    case "fulfilled": {
      const given = o.history.findLast((h) => ["handed_over", "got_it", "delivered"].includes(h.what));
      const replaced = o.newBags.length > 0 && !given;
      return (
        <Card
          state={replaced ? "Replaced" : o.get === "pickup" ? "Picked up" : "Delivered"}
          day={given ? at(given.at) : replaced ? "A new bag is on its way" : "Done"}
          text={given ? handedBy(given, first) : replaced ? "These bags stay with you." : undefined}
        >
          {o.can.includes("undo_hand_over") && o.undoUntil ? (
            <>
              <UndoHandOver shop={work.slug} number={o.number} />
              <Muted size={14}>Until {w.time(o.undoUntil, zone)}</Muted>
            </>
          ) : null}
          {o.can.includes("still_here") && given && !replaced ? (
            <StillHere shop={work.slug} order={o} />
          ) : null}
          {given && !replaced ? bagIsWrong : null}
        </Card>
      );
    }
    case "expired":
      return (
        <Card
          state="Nobody came"
          day={
            o.keptUntil && o.keptUntil >= o.today
              ? `Please keep it until ${day(o.keptUntil)}`
              : "It is yours now"
          }
          text={`The order is closed, and you are paid. ${first} may still come for it, or pay to have it mailed.`}
        >
          {give}
          {label}
        </Card>
      );
    default:
      return (
        <Card
          state={o.status === "cancelled" ? "Cancelled" : "The money went back"}
          day={o.status === "cancelled" ? "Nothing to do" : "This order is over"}
        />
      );
  }
}

function CameBack({
  work,
  order: o,
  label,
  ready,
}: {
  readonly work: Work;
  readonly order: ShopOrder;
  readonly label: ReactNode;
  readonly ready: ReactNode;
}) {
  const first = customerOf(o);
  const chosen = o.asks?.kind === "returned" ? o.asks.chosen : null;
  return (
    <Card
      state="The box came back"
      day={
        chosen === "ship"
          ? "Send it again"
          : chosen === "pick_up" || o.get === "pickup"
            ? `${first} picks it up`
            : `${first} has not chosen yet`
      }
      text={
        <>
          {o.box?.news ? `USPS: ${o.box.news}. ` : ""}
          {chosen === "ship"
            ? `${first} chose that, and the new postage is paid.`
            : chosen === "pick_up" || o.get === "pickup"
              ? "Set it aside at the counter, then say that it is ready."
              : "We asked whether it goes out again or waits at your counter. Please keep it."}{" "}
          It costs you nothing.
        </>
      }
    >
      {label}
      {ready}
      <ButtonLink look="second" full="phone" to={paths.shop(work.slug, `orders/${o.number}/damaged`)}>
        The bags are damaged
      </ButtonLink>
    </Card>
  );
}

function Receive({ order: o }: { readonly order: ShopOrder }) {
  const m = o.money;
  if (!m) return null;
  const first = customerOf(o);
  const commission =
    m.because === "own"
      ? "Commission, 0%, your customer"
      : `Commission, ${w.percent(m.commissionBps)}${m.because === "first" ? ", first order" : ""}`;
  const minus = (cents: number) => w.usd(cents === 0 ? 0 : -cents);
  return (
    <Panel as="section">
      <Stack gap={10}>
        <SmallTitle as="h2">
          {o.isTest
            ? "What you would receive"
            : m.receiveCents < 0
              ? "What it costs you"
              : "What you receive"}
        </SmallTitle>
        <Money
          rows={
            m.because === "new_bag"
              ? [
                  m.receiveCents + m.labelCents !== 0 && {
                    label: m.receiveCents > 0 ? "We buy the bag from you" : "Our commission comes back",
                    value: w.usd(m.receiveCents + m.labelCents),
                  },
                  m.labelCents !== 0 && { label: "Label", value: minus(m.labelCents) },
                  { label: "Together", value: w.usd(m.receiveCents), kind: "sum" },
                ]
              : [
                  { label: "Coffee at your price", value: w.usd(m.coffeeCents) },
                  { label: commission, value: minus(m.commissionCents) },
                  { label: "Card fee", value: minus(m.cardFeeCents) },
                  m.labelCents !== 0 && { label: "Label, free shipping", value: minus(m.labelCents) },
                  { label: "You receive", value: w.usd(m.receiveCents), kind: "sum" },
                ]
          }
        />
        {m.oursCents > 0 ? (
          <Muted size={14}>
            {first} paid {w.usd(m.oursCents)} less. That is on us, not you.
          </Muted>
        ) : null}
        {m.paidOn && !o.isTest && !["cancelled", "refunded"].includes(o.status) ? (
          <Muted size={14}>
            {["fulfilled", "expired"].includes(o.status) ? "With" : "Probably with"} the payout on{" "}
            {w.day(m.paidOn, o.today)}.
          </Muted>
        ) : null}
      </Stack>
    </Panel>
  );
}

type Entry = ShopOrder["history"][number];
const PROOF = { name: "by name", code: "by code", qr: "by QR code", count: "by the count" } as const;
const handedBy = (h: Entry, first = "The customer"): string =>
  h.what === "got_it"
    ? `${first} said that they have it`
    : w.sentence(
        [
          h.by && h.by !== "customer" ? `by ${h.by}` : null,
          h.proof ? PROOF[h.proof] : null,
          h.note === "Photo ID" ? "with a photo ID" : null,
        ]
          .filter(Boolean)
          .join(", "),
      );

const HAPPENED: Readonly<Record<string, string>> = {
  placed: "Ordered",
  changed: "Changed by the customer",
  moved: "Moved to another roast",
  roasted: "Roasted",
  ready: "Ready",
  hold_extended: "Waits longer",
  handed_over: "Handed over",
  got_it: "The customer said that they have it",
  new_time: "A new time",
  counter: "At the counter",
  label_printed: "Label printed",
  label_cancelled: "Label cancelled",
  second_box: "The cancelled label was used, too",
  shipped: "USPS has it",
  late: "Late",
  returned: "The box came back",
  reshipped: "Goes out again",
  delivered: "Delivered",
  expired: "Nobody came",
  cancelled: "Cancelled",
  refunded: "Money went back",
  problem_reported: "A problem",
  problem_decided: "Solved",
  undone: "Undone",
  shop_asked: "We asked you",
  shop_answered: "You answered",
  batch_stopped: "The batch was stopped",
  batch_choice: "The customer chose",
};

/** What somebody tapped at the counter (`makeAtCounter` in core): `another_bag:torn` */
const AT_COUNTER: Readonly<Record<string, string>> = {
  "another_bag:torn": "Another bag, because the first one was open",
  "another_bag:wrong_grind": "Another bag, because of the grind",
  "another_bag:wrong_coffee": "Another bag, because it was the wrong coffee",
  "another_bag:wants_another": "Another bag, because they wanted one",
  "none_left:torn": "The bag was open, and there was no other one",
  "none_left:wrong_grind": "The wrong grind, and there was no other bag",
  "none_left:wrong_coffee": "The wrong coffee, and there was no other bag",
  "none_left:wants_another": "They wanted another bag, and there was none",
  "none_left:not_found": "Nobody could find the bag",
};
const UNDONE: Readonly<Record<string, string>> = {
  forgot: "They forgot it here",
  somebody_else: "It was the wrong name, and the bag is here",
  none_left: "They gave the bag back",
};

/** What happened, and what still comes. */
function history(o: ShopOrder, zone: string): Step[] {
  const past = o.history
    .filter((h) => HAPPENED[h.what])
    .map((h): Step => {
      const kind = h.what === "problem_reported" && h.note ? w.PROBLEMS_AT_SHOP[h.note] : undefined;
      const counter = h.what === "counter" ? AT_COUNTER[h.note ?? ""] : undefined;
      const by =
        h.what === "handed_over"
          ? handedBy(h).toLowerCase()
          : h.by && h.by !== "customer"
            ? `by ${h.by}`
            : "";
      return {
        name: kind ?? counter ?? w.GIFT_NOTES[h.note ?? ""] ?? UNDONE[h.note ?? ""] ?? HAPPENED[h.what],
        detail: [
          w.dayAndTime(h.at, zone, o.today),
          h.what === "new_time" && h.note ? `ready ${w.dayAndTime(h.note, zone, o.today)}` : null,
          by,
        ]
          .filter(Boolean)
          .join(", "),
        state: "done",
      };
    });
  const over = ["fulfilled", "expired", "cancelled", "refunded"].includes(o.status);
  if (over) return past;
  const seen = new Set(o.history.map((h) => h.what));
  const waits = ["placed", "scheduled"].includes(o.status);
  const later: Step[] = [
    ...(waits && o.roastOn
      ? [{ name: "Roast", detail: w.day(o.roastOn, o.today), state: "next" as const }]
      : []),
    ...(o.get === "pickup"
      ? [
          ...(o.status === "ready" ? [] : [{ name: "Ready", state: "later" as const }]),
          { name: "Handed over", detail: "We record who, when, and how", state: "later" as const },
        ]
      : [
          ...(seen.has("label_printed") ? [] : [{ name: "Label", state: "later" as const }]),
          ...(o.status === "shipped" ? [] : [{ name: "USPS has it", state: "later" as const }]),
          { name: "Delivered", state: "later" as const },
        ]),
  ];
  if (!later.some((s) => s.state === "next") && later[0]) later[0] = { ...later[0], state: "next" };
  return [...past, ...later];
}
