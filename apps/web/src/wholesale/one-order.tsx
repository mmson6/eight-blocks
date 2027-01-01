import type { BusinessOrderNow, WholesaleOrderPage, Work } from "@eightblocks/contracts";
import { businessOrderIsOver, businessOrderIsToGo, businessOrderMayGo } from "@eightblocks/core/live";
import {
  ButtonLink,
  Facts,
  Inline,
  Line,
  Lines,
  Money,
  Muted,
  Note,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
  TextLink,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { addressLines } from "../business/invoice-paper";
import { paths } from "../paths";

import { AnswerAsk, CallOff, TakeOff } from "./order-steps";
import { TakeBack, WentOut } from "./went-out";

interface Props {
  readonly work: Work;
  readonly order: WholesaleOrderPage;
}

/** One order of a business, for whoever answers, packs or brings it. */
export function ShopOrderPage({ work, order: o }: Props) {
  const lead = work.can.manager;
  return (
    <Split
      width={340}
      gap={[28, 56]}
      side={
        <Stack gap={24}>
          {o.kind === "sample" ? null : <Invoice work={work} order={o} />}
          {lead ? (
            <TextLink to={paths.shop(work.slug, `wholesale/accounts/${o.company.accountId}`)}>
              Everything about {o.company.name}
            </TextLink>
          ) : null}
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        {w.say(STANDS, o.state, { work, order: o })}
        {o.takenOut.length > 0 && !businessOrderIsOver(o.state) ? (
          <Muted as="p">
            {o.takenOut.map((t) => w.takenOut(t, o.today)).join(" ")} We have told {o.company.name}.
          </Muted>
        ) : null}
        <Bags order={o} />
        <WhoAndWhere order={o} />
        {lead && businessOrderIsToGo(o.state) ? (
          <CallOff shop={work.slug} number={o.number} name={o.company.name} />
        ) : null}
      </Stack>
    </Split>
  );
}

function Invoice({ work, order: o }: Props) {
  const coffeeBack = o.credits.reduce((n, c) => n + c.coffeeCents, 0);
  const allBack = o.credits.reduce((n, c) => n + c.coffeeCents + c.taxCents, 0);
  return (
    <Panel>
      <Stack gap={12}>
        <SmallTitle as="h2">Invoice</SmallTitle>
        <Money
          rows={[
            { label: "Coffee", value: w.usd(o.coffeeCents) },
            { label: "Sales tax", value: o.taxCents > 0 ? w.usd(o.taxCents) : "None" },
            ...o.credits.map((c) => ({
              label: `Taken off: ${c.because}`,
              value: `−${w.usd(c.coffeeCents + c.taxCents)}`,
            })),
            { label: "Total", value: w.usd(o.coffeeCents + o.taxCents - allBack), kind: "total" as const },
          ]}
        />
        <Muted size={15}>
          <WhichInvoice work={work} order={o} />
        </Muted>
        {work.can.manager && o.state.is === "went_out" && coffeeBack < o.coffeeCents ? (
          <TakeOff shop={work.slug} number={o.number} left={o.coffeeCents - coffeeBack} />
        ) : null}
      </Stack>
    </Panel>
  );
}
function WhichInvoice({ work, order: o }: Props) {
  if (!o.bill)
    return businessOrderIsOver(o.state)
      ? "Nothing is owed."
      : "It stands on an invoice from the moment it goes out.";
  if (!work.can.numbers) return `It stands on invoice ${o.bill}.`;
  return (
    <>
      It stands on{" "}
      <Inline to={paths.shop(work.slug, `wholesale/invoices/${o.bill}`)}>invoice {o.bill}</Inline>.
    </>
  );
}

const STANDS: w.Says<BusinessOrderNow, [Props], React.ReactNode> = {
  asked: (now, p) =>
    now.withAccount ? (
      <FirstTime {...p} />
    ) : (
      <AnswerAsk shop={p.work.slug} order={p.order} mayAnswer={p.work.can.manager} />
    ),
  declined: (now) => <Ended title="You said no" because={now.because} />,
  no_answer: (now, { order: o }) => <Ended title={w.say(w.SHOP_ORDER, now, o)} because={null} />,
  called_off: (now) => (
    <Ended title={now.by === "company" ? "They called it off" : "It was called off"} because={now.because} />
  ),
  went_out: (now, p) => <ItIsOut {...p} now={now} />,
  stays_in_shop: (_, p) => <KeepItHere {...p} />,
  goes_out: (now, p) => {
    const { getsThere, today } = p.order;
    const day = w.day(now.on, today);
    const plan = {
      delivery: `You bring it ${day}`,
      shipping: `You ship it ${day}`,
      pickup: `They pick it up from ${day} on`,
    };
    return <ToGo {...p} title={plan[getsThere]} />;
  },
  was_due: (now, p) => <ToGo {...p} title={`Was due ${w.day(now.on, p.order.today)}. Did it go out?`} />,
  without_roast: (_, p) => <ToGo {...p} title={w.GETS_THERE[p.order.getsThere] ?? ""} />,
};

function FirstTime({ work, order: o }: Props) {
  const lead = work.can.manager;
  return (
    <Note kind="look" title={`${o.company.name} orders for the first time`} live={false}>
      <span>
        {lead
          ? "Say yes to them once, and this order goes into the roast."
          : "An owner or a manager says yes to them. Then this order goes into the roast."}
      </span>
      {lead ? (
        <div className="note__act">
          <ButtonLink small to={paths.shop(work.slug, `wholesale/accounts/${o.company.accountId}`)}>
            Look at them
          </ButtonLink>
        </div>
      ) : null}
    </Note>
  );
}

function Ended({ title, because }: { readonly title: string; readonly because: string | null }) {
  const why = w.whyEnded(because);
  return (
    <Note kind="info" icon="x" title={title} live={false}>
      {why ? <span>{why}</span> : null}
    </Note>
  );
}

function ItIsOut({
  work,
  order: o,
  now,
}: Props & {
  readonly now: Extract<BusinessOrderNow, { is: "went_out" }>;
}) {
  return (
    <>
      {o.stopped.length > 0 ? (
        <Note kind="look" title={`${w.list(o.stopped.map((s) => s.coffee))} was stopped`} live={false}>
          <span>
            {o.stopped.some((s) => s.kind === "safety") ? "Nobody should drink it. " : ""}
            Call {o.company.name}: they pour it all day.{" "}
            {o.stopped.every((s) => s.message !== null)
              ? "We have told them, and it is off their invoice."
              : "We tell them, and then it comes off their invoice."}
          </span>
        </Note>
      ) : null}
      <Note kind="calm" title={w.say(w.SHOP_ORDER, now, o)} live={now.undoUntil !== null}>
        {now.undoUntil ? (
          <>
            <span>They hear it at {w.time(now.undoUntil, o.timeZone)}. Until then you can take it back.</span>
            <div className="note__act">
              <TakeBack shop={work.slug} number={o.number} />
            </div>
          </>
        ) : null}
      </Note>
    </>
  );
}

/** Its roast was stopped before it left. */
function KeepItHere({ order: o }: Pick<Props, "order">) {
  const says = w.keepItHere({
    stopped: o.stopped,
    company: o.company.name,
    hasRest: o.lines.length > o.stopped.length,
    today: o.today,
  });
  return (
    <Note kind="look" title={says.title} live={false}>
      <span>{says.text}</span>
    </Note>
  );
}

/** In the shop, and it leaves one day. */
function ToGo({ work, order: o, title }: Props & { readonly title: string }) {
  const { state } = o;
  const changes =
    o.openUntil && state.is === "goes_out" && state.roast === "open"
      ? ` They can change it until ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}.`
      : "";
  return (
    <Stack gap={12}>
      <Text as="p" strong size={20}>
        {title}
      </Text>
      <Muted as="p">
        {o.roastOn
          ? `It is in the roast of ${w.day(o.roastOn, o.today)}.${changes}`
          : "It waits for a roast."}
      </Muted>
      {businessOrderMayGo(state) ? (
        <div>
          <WentOut
            shop={work.slug}
            order={{ number: o.number, company: o.company.name, getsThere: o.getsThere }}
            look="main"
          />
        </div>
      ) : null}
    </Stack>
  );
}

function whatTheListIs(now: BusinessOrderNow): string {
  if (now.is === "asked") return "What they ask for";
  if (!businessOrderIsToGo(now)) return "What was in it";
  return now.is === "stays_in_shop" ? "What is in it" : "What to pack";
}
function Bags({ order: o }: Pick<Props, "order">) {
  const isSample = o.kind === "sample";
  const name = whatTheListIs(o.state);
  return (
    <Stack gap={8} as="section">
      <SmallTitle as="h2">{name}</SmallTitle>
      <Lines label={name} className="rows--lined">
        {o.lines.map((l) => (
          <Line
            key={l.rowId}
            title={l.name}
            sub={isSample ? w.SAMPLE_SAYS : `${w.bagsOf(l.bags)}, ${w.grind(o.grind)}`}
            value={isSample ? "$0.00" : w.usd(l.bags * l.priceCents)}
          />
        ))}
      </Lines>
    </Stack>
  );
}

const WhoAndWhere = ({ order: o }: Pick<Props, "order">) => (
  <Facts
    rows={[
      o.kind !== "order" && ["What it is", w.ORDER_KINDS[o.kind]],
      o.event && ["For", w.sentence(w.eventSays(o.event, o.today))],
      o.words !== null && ["Their words", o.words],
      [
        o.getsThere === "pickup" ? "Who" : "Where",
        <span key="where">
          {[o.shipTo.recipient, ...addressLines(o.shipTo)].map((l) => (
            <span key={l} style={{ display: "block" }}>
              {l}
            </span>
          ))}
        </span>,
      ],
      o.deliverNote !== null && ["At the door", o.deliverNote],
      o.phone !== null && [
        "Phone",
        <Inline key="p" to={`tel:${o.phone.replace(/[^\d+]/g, "")}`}>
          {w.phoneNumber(o.phone)}
        </Inline>,
      ],
      [
        "Email",
        <Inline key="e" to={`mailto:${o.email}`}>
          {o.email}
        </Inline>,
      ],
      o.tracking !== null && [
        "USPS",
        <Inline key="t" to={w.tracking(o.tracking)}>
          {o.tracking}
        </Inline>,
      ],
      o.typed && ["Written down", "By your shop, after a call or a text"],
    ]}
  />
);
