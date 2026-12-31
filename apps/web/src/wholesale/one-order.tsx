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

/** Its roast was stopped before it left. */
function Keep({ company, order: o }: { readonly company: string; readonly order: WholesaleOrderPage }) {
  const says = w.keepItHere({
    stopped: o.stopped,
    company,
    hasRest: o.lines.length > o.stopped.length,
    today: o.today,
  });
  return (
    <Note kind="look" title={says.title} live={false}>
      <span>{says.text}</span>
    </Note>
  );
}

/** One order of a business, for whoever answers, packs or brings it. */
export function ShopOrderPage({
  work,
  order: o,
}: {
  readonly work: Work;
  readonly order: WholesaleOrderPage;
}) {
  const { slug } = work;
  const lead = leads(work);
  const isSample = o.kind === "sample";
  const isOver = o.status === "declined" || o.status === "cancelled";
  const day = o.goesOutOn ? w.day(o.goesOutOn, o.today) : null;
  const plan =
    o.getsThere === "delivery"
      ? `You bring it${day ? ` ${day}` : ""}`
      : o.getsThere === "shipping"
        ? `You ship it${day ? ` ${day}` : ""}`
        : `They pick it up${day ? ` from ${day} on` : ""}`;
  const packs =
    o.status === "asked"
      ? "What they ask for"
      : o.status !== "placed"
        ? "What was in it"
        : o.stopped.length > 0
          ? "What is in it"
          : "What to pack";
  const credits = o.credits.reduce((n, c) => n + c.coffeeCents, 0);
  const why = o.ended ? w.whyEnded(o.ended.because) : null;
  return (
    <Split
      width={340}
      gap={[28, 56]}
      side={
        <Stack gap={24}>
          {isSample ? null : (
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
                    {
                      label: "Total",
                      value: w.usd(
                        o.coffeeCents +
                          o.taxCents -
                          o.credits.reduce((n, c) => n + c.coffeeCents + c.taxCents, 0),
                      ),
                      kind: "total" as const,
                    },
                  ]}
                />
                <Muted size={15}>
                  {o.bill ? (
                    seesMoney(work) ? (
                      <>
                        It stands on{" "}
                        <Inline to={paths.shop(slug, `wholesale/invoices/${o.bill}`)}>
                          invoice {o.bill}
                        </Inline>
                        .
                      </>
                    ) : (
                      `It stands on invoice ${o.bill}.`
                    )
                  ) : isOver ? (
                    "Nothing is owed."
                  ) : (
                    "It stands on an invoice from the moment it goes out."
                  )}
                </Muted>
                {lead && o.status === "out" && credits < o.coffeeCents ? (
                  <TakeOff shop={slug} number={o.number} left={o.coffeeCents - credits} />
                ) : null}
              </Stack>
            </Panel>
          )}
          {lead ? (
            <TextLink to={paths.shop(slug, `wholesale/accounts/${o.company.accountId}`)}>
              Everything about {o.company.name}
            </TextLink>
          ) : null}
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        {o.status === "asked" && (o.kind === "event" || isSample) ? (
          <AnswerAsk shop={slug} order={o} mayAnswer={lead} />
        ) : o.status === "asked" ? (
          <Note kind="look" title={`${o.company.name} orders for the first time`} live={false}>
            <span>
              {lead
                ? "Say yes to them once, and this order goes into the roast."
                : "An owner or a manager says yes to them. Then this order goes into the roast."}
            </span>
            {lead ? (
              <div className="note__act">
                <ButtonLink small to={paths.shop(slug, `wholesale/accounts/${o.company.accountId}`)}>
                  Look at them
                </ButtonLink>
              </div>
            ) : null}
          </Note>
        ) : isOver ? (
          <Note
            kind="info"
            icon="x"
            title={
              o.status === "declined"
                ? "You said no"
                : o.ended?.by === "company"
                  ? "They called it off"
                  : "It was called off"
            }
            live={false}
          >
            {why ? <span>{why}</span> : null}
          </Note>
        ) : o.status === "out" && o.outAt ? (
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
              title={w.wentOutSays(o.getsThere, o.outAt, o.timeZone, o.today)}
              live={o.undoUntil !== null}
            >
              {o.undoUntil ? (
                <>
                  <span>
                    They hear it at {w.time(o.undoUntil, o.timeZone)}. Until then you can take it back.
                  </span>
                  <div className="note__act">
                    <TakeBack shop={slug} number={o.number} />
                  </div>
                </>
              ) : null}
            </Note>
          </>
        ) : o.stopped.length > 0 ? (
          <Keep company={o.company.name} order={o} />
        ) : (
          <Stack gap={12}>
            <Text as="p" strong size={20}>
              {plan}
            </Text>
            <Muted as="p">
              {o.roastOn
                ? `It is in the roast of ${w.day(o.roastOn, o.today)}.${o.openUntil && o.roastOn > o.today ? ` They can change it until ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}.` : ""}`
                : "It waits for a roast."}
            </Muted>
            {o.mayGoOut ? (
              <div>
                <WentOut
                  shop={slug}
                  order={{ number: o.number, company: o.company.name, getsThere: o.getsThere }}
                  look="main"
                />
              </div>
            ) : null}
          </Stack>
        )}
        {o.takenOut.length > 0 && !isOver ? (
          <Muted as="p">
            {o.takenOut.map((t) => w.takenOut(t, o.today)).join(" ")} We have told {o.company.name}.
          </Muted>
        ) : null}
        <Stack gap={8} as="section">
          <SmallTitle as="h2">{packs}</SmallTitle>
          <Lines label={packs} className="rows--lined">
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
        {lead && o.status === "placed" ? (
          <CallOff shop={slug} number={o.number} name={o.company.name} />
        ) : null}
      </Stack>
    </Split>
  );
}
