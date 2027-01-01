import type { ShopOrder, Work } from "@eightblocks/contracts";
import { isInTheShop, isUnderWay, placeOf } from "@eightblocks/core/live";
import {
  ButtonLink,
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
  Text,
  Timeline,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { CannotMake } from "./cannot-make";
import { HideName } from "./what-happened";
import { WhereItStands } from "./where";

/** A gift, and nobody has said yet where it goes. */
export const waitsForAddress = (o: ShopOrder): boolean => placeOf(o.state).is === "waits_for_address";

export const orderSub = (o: ShopOrder): string =>
  [
    o.number,
    o.get === "pickup" ? "pickup" : waitsForAddress(o) ? "no address yet" : `ship to ${o.town ?? "them"}`,
    o.isTest ? "test order" : null,
    o.gift ? `a gift from ${w.firstName(o.gift.from)}` : null,
    o.regular ? w.everyWeeks(o.regular) : null,
    o.replaces ? `a new bag for ${o.replaces}` : null,
  ]
    .filter(Boolean)
    .join(", ");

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
  const first = w.decides(o);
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
                  We keep the contact details of customers we bring.
                  {work.can.write ? " Ask us and we pass on a message." : ""}
                </Muted>
              )}
              {o.emailFails ? (
                <Text as="p" size={14} tone="warning">
                  Their email does not work. Please tell them at the counter.
                </Text>
              ) : null}
              {o.typedName ? (
                <Muted as="p" size={14}>
                  They write it {o.typedName}. On the bag stands {w.shortName(o.called)}, so that everybody
                  can read it.
                </Muted>
              ) : null}
              {work.can.write ? (
                <div>
                  <ButtonLink look="second" small to={to(`orders/${o.number}/message`)}>
                    Send a message
                  </ButtonLink>
                </div>
              ) : null}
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
                {w.problemAtShop(p.status)}. <Inline to={to(`problems/${p.id}`)}>Look at it</Inline>
              </span>
            </Note>
          ))}
        <Told work={work} order={o} />
        <WhereItStands work={work} order={o} code={code} />
        <Stack gap={10} as="section">
          <Title>Pack</Title>
          {o.items.map((i) => (
            <Row key={i.id} gap={14}>
              <Photo photo={i.photo} name={i.name} height={84} width={68} decorative />
              <Stack className="grow">
                <strong>{i.name}</strong>
                <Muted>
                  {i.size}, {w.grind(i.grind)}, {w.count(i.quantity, "bag")}
                  {w.fromRoast(o.items, i)}
                </Muted>
                {i.stopped ? <State tone="bad">{w.whyStopped(o)}</State> : null}
              </Stack>
              <strong className="num">{o.replaces ? "" : w.usd(i.cents)}</strong>
            </Row>
          ))}
          {o.without.length > 0 ? <Muted>{w.notInIt(o.without)}</Muted> : null}
        </Stack>
        {o.gift && !isPaidBack(o) ? <TheGift work={work} order={o} /> : null}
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
          <Timeline steps={w.shopHistory(o, work.timeZone)} />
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

const isPaidBack = (o: ShopOrder): boolean => ["cancelled", "refunded"].includes(placeOf(o.state).is);

/** What whoever stands behind the counter has to know before anything else (roasters 3.21). */
function Told({ work, order: o }: { readonly work: Work; readonly order: ShopOrder }) {
  if (isPaidBack(o)) return null;
  const isHere = isInTheShop(o.state);
  const { is } = placeOf(o.state);
  const lines = [
    o.atBankSince
      ? `They asked their bank for the money ${w.when(w.dayAt(o.atBankSince, work.timeZone), o.today)}. We answer the bank, and you have nothing to do.`
      : null,
    w.staysHere(o.items) && isHere
      ? `${w.staysHere(o.items)}. ${w.whyItStays(o.items)}. The rest may go.`
      : null,
    o.friend && isHere ? `Somebody else picks it up. They say “${o.called}”, and they have the code.` : null,
    o.newTime && o.pickupFrom && isHere && !["ready", "still_there", "given_away"].includes(is)
      ? `You told them that it is ready ${w.dayAndTime(o.pickupFrom, work.timeZone, o.today)}.`
      : null,
    o.neighbor && is === "ready"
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
            {waitsForAddress(o)
              ? `We asked ${them} where it goes. Once we know, you can print the card for the box here.`
              : "Put the card in the box, and nothing with a price."}
          </Text>
          {g.note ? <Muted size={15}>“{g.note}”</Muted> : null}
        </Stack>
        {waitsForAddress(o) ? null : (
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

function Receive({ order: o }: { readonly order: ShopOrder }) {
  const m = o.money;
  if (!m) return null;
  const first = w.decides(o);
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
                  m.backCents !== 0 && { label: "Went back to the customer", value: minus(m.backCents) },
                  { label: "You receive", value: w.usd(m.receiveCents), kind: "sum" },
                ]
          }
        />
        {m.oursCents > 0 ? (
          <Muted size={14}>
            {first} paid {w.usd(m.oursCents)} less. That is on us, not you.
          </Muted>
        ) : null}
        {m.paidOn && !o.isTest && !isPaidBack(o) ? (
          <Muted size={14}>
            {isInTheShop(o.state) || isUnderWay(o.state) ? "Probably with" : "With"} the payout on{" "}
            {w.day(m.paidOn, o.today)}.
          </Muted>
        ) : null}
      </Stack>
    </Panel>
  );
}
