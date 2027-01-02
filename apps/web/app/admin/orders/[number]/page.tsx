import { getPayment, type Payment, type PaymentOrder } from "@eightblocks/contracts";
import { isReportOpen, placeOf } from "@eightblocks/core/live";
import {
  ButtonLink,
  Facts,
  Inline,
  Muted,
  Note,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
  State,
  type Step,
  Table,
  Text,
  Timeline,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { RefundBack } from "../../../../src/ours/refund-back";
import { RefundButton } from "../../../../src/ours/refund-sheet";
import { paths } from "../../../../src/paths";
import { askOurs } from "../../../../src/server/ours";

interface Params {
  readonly params: Promise<{ readonly number: string }>;
}
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return { title: decodeURIComponent((await params).number).slice(0, 20) };
}

/** One payment and its orders (Web 10.3). */
export default async function Page({ params }: Params) {
  const number = decodeURIComponent((await params).number);
  const p = await askOurs(getPayment, { params: { number } }, paths.admin(`orders/${number}`));
  return (
    <OursPage
      on="Orders"
      title={p.number}
      sub={`Paid ${w.dayAndTime(p.paidAt, p.timeZone, p.today)}`}
      back="orders"
    >
      <Split width={320} gap={[32, 40]} side={<About payment={p} />}>
        <Stack gap={[28, 36]}>
          {p.dispute?.state.is === "open" ? (
            <Note kind="bad" title="The customer went to the bank" live={false}>
              <Inline to={paths.admin("problems", { show: "disputes" })}>
                Answer it, or accept the loss
              </Inline>
            </Note>
          ) : null}
          {p.cameBack.map((r) => (
            <RefundBack
              key={r.id}
              refund={r}
              many={p.orders.length > 1}
              timeZone={p.timeZone}
              today={p.today}
            />
          ))}
          <Sums payment={p} />
          {p.orders.map((o) => (
            <Order key={o.number} order={o} today={p.today} />
          ))}
          <Stack gap={10} as="section">
            <Title>What happened</Title>
            <Timeline steps={steps(p)} />
          </Stack>
        </Stack>
      </Split>
    </OursPage>
  );
}

/** "EB-1042-A" → "A" */
const letter = (number: string): string => number.split("-")[2] ?? number;

function Sums({ payment: p }: { readonly payment: Payment }) {
  const sum = (of: (o: PaymentOrder) => number) => p.orders.reduce((s, o) => s + of(o), 0);
  const cells = (of: (f: (o: PaymentOrder) => number) => number) => [
    w.usd(of((o) => o.coffeeCents)),
    w.usd(-of((o) => o.discountCents)),
    w.usd(of((o) => o.shippingCents)),
    w.usd(of((o) => o.taxCents)),
    w.usd(of((o) => o.paidCents)),
    w.usd(of((o) => o.commissionCents)),
  ];
  return (
    <Table
      caption="What was paid"
      columns={[
        { name: "Order", width: "24%" },
        { name: "Coffee", right: true },
        { name: "Discount", right: true },
        { name: "Shipping", right: true },
        { name: "Tax", right: true },
        { name: "Paid", right: true },
        { name: "Commission", right: true },
      ]}
      rows={p.orders.map((o) => ({
        key: o.number,
        cells: [`${letter(o.number)}, ${w.shortShop(o.shop.name)}`, ...cells((f) => f(o))],
        phone: {
          title: `${letter(o.number)}, ${w.shortShop(o.shop.name)}`,
          sub: `Coffee ${w.usd(o.coffeeCents)}, our commission ${w.usd(o.commissionCents)}`,
          value: w.usd(o.paidCents),
        },
      }))}
      {...(p.orders.length > 1 ? { foot: ["Payment", ...cells(sum)] } : {})}
      {...(p.orders.length > 1
        ? {
            phoneFoot: {
              title: "Payment",
              sub: `Commission ${w.usd(sum((o) => o.commissionCents))}`,
              value: w.usd(p.totalCents),
            },
          }
        : {})}
    />
  );
}

function Order({ order: o, today }: { readonly order: PaymentOrder; readonly today: string }) {
  const next = w.whatIsNext(o, today);
  const open = o.reports.filter((r) => isReportOpen(r.state));
  return (
    <Stack gap={12} as="section">
      <Row between wrap gap={12}>
        <Title>
          {letter(o.number)}, {w.shortShop(o.shop.name)}
        </Title>
        <State {...(open.length > 0 ? { tone: "bad" as const } : {})}>
          {open.length > 0 ? "Problem" : w.howItStands(o)}
        </State>
      </Row>
      <Facts
        rows={[
          [
            "Bags",
            o.items
              .map((i) => `${i.quantity} ${i.name}, ${i.size}, ${w.grind(i.grind).toLowerCase()}`)
              .join("; "),
          ],
          o.without.length > 0 && [
            "Not in it anymore",
            o.without.map((i) => `${i.quantity} ${i.name}, ${i.size}`).join("; "),
          ],
          [
            o.get === "pickup" ? "Picks up" : "Ships to",
            o.get === "pickup"
              ? o.name || "No name"
              : o.shipTo
                ? `${o.name}, ${o.shipTo}`
                : `${o.name}, nobody has said yet where`,
          ],
          o.gift !== null && ["A gift", giftSays(o.gift, placeOf(o.state).is === "waits_for_address")],
          next && [next.name, next.when || "Any time now"],
          o.tracking !== null && [
            "Tracking",
            <a key="t" className="link" href={w.tracking(o.tracking)} rel="noreferrer" target="_blank">
              {o.tracking}
            </a>,
          ],
          o.refundedCents > 0 && ["Went back", w.usd(o.refundedCents)],
          ["Why this fee", w.whyThisFee(o)],
        ]}
      />
      <Row gap={10} wrap>
        {o.leftCents > 0 ? <RefundButton order={o} /> : null}
        {o.reports.map((r) => (
          <ButtonLink key={r.id} look="second" small to={paths.admin(`problems/${r.id}`)}>
            {w.problemForUs(r.kind)}
          </ButtonLink>
        ))}
        <ButtonLink look="second" small to={paths.admin(`roasteries/${o.shop.slug}`)}>
          About {w.shortShop(o.shop.name)}
        </ButtonLink>
      </Row>
    </Stack>
  );
}

/** Whose hands typed the address, and whom we asked for it. */
const giftSays = (g: NonNullable<PaymentOrder["gift"]>, isAsked: boolean): string =>
  g.email === null
    ? `For ${g.to}. The customer typed the address, so ${w.firstName(g.to)} has not heard from us`
    : isAsked
      ? `For ${g.to}. We asked ${g.email} where it goes`
      : g.answeredBy === "giver"
        ? `For ${g.to}. We asked ${g.email}, and the customer typed the address after all`
        : `For ${g.to}. We asked ${g.email}, who gave the address. The customer does not see it`;

/** What happened, and then what is left to happen, the nearest first. */
function steps(p: Payment): Step[] {
  const many = p.orders.length > 1;
  const about = (order: string | null) => (many && order ? `${letter(order)}: ` : "");
  const at = (moment: string) => w.lately(moment, p.timeZone, p.today);
  const done: Step[] = p.history.map((h) => {
    const words = w.happened(h);
    // One receipt for the whole payment.
    const start = h.detail === "receipt" ? "" : about(h.order);
    return {
      name: start ? `${start}${words.charAt(0).toLowerCase()}${words.slice(1)}` : words,
      detail: at(h.at),
      state: "done",
    };
  });
  const ahead = p.orders
    .map((o) => ({ o, next: w.whatIsNext(o, p.today) }))
    .filter((x) => x.next !== null)
    .sort((a, b) => (a.o.roastOn ?? "").localeCompare(b.o.roastOn ?? ""));
  return [
    ...done,
    ...ahead.map(
      ({ o, next }, i): Step => ({
        name: `${about(o.number)}${about(o.number) ? next?.name.toLowerCase() : next?.name}`,
        detail: next?.when,
        state: i === 0 ? "next" : "later",
      }),
    ),
  ];
}

const About = ({ payment: { customer: c, talks, orders, today } }: { readonly payment: Payment }) => (
  <Stack gap={16}>
    <Panel>
      <Stack gap={4}>
        <SmallTitle as="h2">Customer</SmallTitle>
        <Facts
          rows={[
            [
              "Name",
              <Inline key="n" to={paths.admin(`customers/${c.id}`)}>
                {c.name || "No name"}
              </Inline>,
            ],
            ["Email", c.email ?? "None"],
            [
              "Orders",
              c.firstOn ? `${c.orders}, first on ${w.monthDay(c.firstOn, today)}` : String(c.orders),
            ],
            [
              "Problems",
              c.reports === 0 ? "None" : `${c.reports}${c.refunded > 0 ? `, ${c.refunded} refunded` : ""}`,
            ],
          ]}
        />
        {c.isStopped ? <Text tone="error">We stopped this account.</Text> : null}
        {c.emailFails ? <Text tone="error">Their email address does not work.</Text> : null}
        {c.hasAccount ? null : <Muted size={14}>Bought without an account.</Muted>}
      </Stack>
    </Panel>
    {talks.map((t) => (
      <ButtonLink key={t.id} look="second" full to={paths.admin(`messages/talk/${t.id}`)}>
        {t.state.is === "open" ? "They wrote to us" : "What we wrote"}
      </ButtonLink>
    ))}
    {/* A payment with two shops has a number that no order has. */}
    <ButtonLink look="second" full to={paths.admin(`customers/${c.id}`, { write: orders[0]?.number ?? "" })}>
      Email the customer
    </ButtonLink>
  </Stack>
);
