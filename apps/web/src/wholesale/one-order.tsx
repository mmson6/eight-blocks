import type { WholesaleOrderPage, Work } from "@eightblocks/contracts";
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
import { leads, seesMoney } from "../server/work";
import { AnswerAsk, CallOff, TakeOff } from "./order-steps";
import { TakeBack, WentOut } from "./went-out";

interface Props {
  readonly work: Work;
  readonly order: WholesaleOrderPage;
}
const isOver = (o: WholesaleOrderPage): boolean => o.status === "declined" || o.status === "cancelled";

/** One order of a business, for whoever answers, packs or brings it. */
export function ShopOrderPage({ work, order: o }: Props) {
  const lead = leads(work);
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
        <WhereItStands work={work} order={o} />
        {o.takenOut.length > 0 && !isOver(o) ? (
          <Muted as="p">
            {o.takenOut.map((t) => w.takenOut(t, o.today)).join(" ")} We have told {o.company.name}.
          </Muted>
        ) : null}
        <Bags order={o} />
        <WhoAndWhere order={o} />
        {lead && o.status === "placed" ? (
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
        {leads(work) && o.status === "out" && coffeeBack < o.coffeeCents ? (
          <TakeOff shop={work.slug} number={o.number} left={o.coffeeCents - coffeeBack} />
        ) : null}
      </Stack>
    </Panel>
  );
}
function WhichInvoice({ work, order: o }: Props) {
  if (!o.bill) return isOver(o) ? "Nothing is owed." : "It stands on an invoice from the moment it goes out.";
  if (!seesMoney(work)) return `It stands on invoice ${o.bill}.`;
  return (
    <>
      It stands on{" "}
      <Inline to={paths.shop(work.slug, `wholesale/invoices/${o.bill}`)}>invoice {o.bill}</Inline>.
    </>
  );
}

function WhereItStands({ work, order: o }: Props) {
  if (o.status === "asked")
    return o.kind === "order" ? (
      <FirstTime work={work} order={o} />
    ) : (
      <AnswerAsk shop={work.slug} order={o} mayAnswer={leads(work)} />
    );
  if (isOver(o)) return <NothingToDo order={o} />;
  if (o.status === "out" && o.outAt) return <ItIsOut work={work} order={o} at={o.outAt} />;
  return o.stopped.length > 0 ? <KeepItHere order={o} /> : <WhatIsPlanned work={work} order={o} />;
}

function FirstTime({ work, order: o }: Props) {
  const lead = leads(work);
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

function NothingToDo({ order: o }: Pick<Props, "order">) {
  const why = o.ended ? w.whyEnded(o.ended.because) : null;
  const calledOff = o.ended?.by === "company" ? "They called it off" : "It was called off";
  return (
    <Note kind="info" icon="x" title={o.status === "declined" ? "You said no" : calledOff} live={false}>
      {why ? <span>{why}</span> : null}
    </Note>
  );
}

function ItIsOut({ work, order: o, at }: Props & { readonly at: string }) {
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
      <Note
        kind="calm"
        title={w.wentOutSays(o.getsThere, at, o.timeZone, o.today)}
        live={o.undoUntil !== null}
      >
        {o.undoUntil ? (
          <>
            <span>They hear it at {w.time(o.undoUntil, o.timeZone)}. Until then you can take it back.</span>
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

function WhatIsPlanned({ work, order: o }: Props) {
  const day = o.goesOutOn ? ` ${w.day(o.goesOutOn, o.today)}` : "";
  const plan = {
    delivery: `You bring it${day}`,
    shipping: `You ship it${day}`,
    pickup: `They pick it up${day && ` from${day} on`}`,
  }[o.getsThere];
  const changes =
    o.openUntil && o.roastOn && o.roastOn > o.today
      ? ` They can change it until ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}.`
      : "";
  return (
    <Stack gap={12}>
      <Text as="p" strong size={20}>
        {plan}
      </Text>
      <Muted as="p">
        {o.roastOn
          ? `It is in the roast of ${w.day(o.roastOn, o.today)}.${changes}`
          : "It waits for a roast."}
      </Muted>
      {o.mayGoOut ? (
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

function whatTheListIs(o: WholesaleOrderPage): string {
  if (o.status === "asked") return "What they ask for";
  if (o.status !== "placed") return "What was in it";
  return o.stopped.length > 0 ? "What is in it" : "What to pack";
}
function Bags({ order: o }: Pick<Props, "order">) {
  const isSample = o.kind === "sample";
  const name = whatTheListIs(o);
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
