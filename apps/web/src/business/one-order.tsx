import type { BusinessOrderPage } from "@eightblocks/contracts";
import {
  Facts,
  Inline,
  Money,
  Muted,
  Note,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
  Timeline,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { OrderSteps } from "./order-steps";

/** Somebody at the roaster can forget to press "It went out". */
const NOT_SERVE = "If you have it already, please do not serve it.";
const TITLES: Readonly<Record<string, string>> = {
  asked: "It waits for their yes",
  declined: "They said no",
  cancelled: "It was called off",
};

/** One order of a business: when it is roasted, how it gets there, what is in it, and what can still be changed. */
export function OrderOfBusiness({
  company,
  order: o,
}: {
  readonly company: string;
  readonly order: BusinessOrderPage;
}) {
  const shop = w.shortShop(o.shop.name);
  const isOver = o.status === "declined" || o.status === "cancelled";
  const isSample = o.kind === "sample";
  const taken = o.credits.reduce((n, c) => n + c.coffeeCents + c.taxCents, 0);
  const total = o.coffeeCents + o.taxCents;
  const leaves = o.goesOutOn ? w.sentence(w.leavesSays(o.getsThere, o.goesOutOn, o.today)) : null;
  const title =
    TITLES[o.status] ??
    (o.status === "out" && o.outAt
      ? w.wentOutSays(o.getsThere, o.outAt, o.timeZone, o.today)
      : (leaves ?? "Ordered"));
  const why = o.ended ? w.whyEnded(o.ended.because) : null;
  return (
    <Split
      width={320}
      gap={[28, 56]}
      side={
        <Stack gap={24}>
          <Panel>
            <Stack gap={12}>
              <SmallTitle as="h2">{isSample ? "What it costs" : "On your invoice"}</SmallTitle>
              {isSample ? (
                <Muted as="p">Nothing. {w.SAMPLE_SAYS}.</Muted>
              ) : (
                <>
                  <Money
                    rows={[
                      { label: "Coffee", value: w.usd(o.coffeeCents) },
                      o.taxCents > 0 && { label: "Sales tax", value: w.usd(o.taxCents) },
                      ...o.credits.map((c) => ({
                        label: `Taken off: ${c.because}`,
                        value: `−${w.usd(c.coffeeCents + c.taxCents)}`,
                      })),
                      { label: "Total", value: w.usd(Math.max(0, total - taken)), kind: "total" as const },
                    ]}
                  />
                  <Muted as="p" size={15}>
                    {o.bill ? (
                      <>
                        It stands on{" "}
                        <Inline to={paths.business(company, `invoices/${o.bill}`)}>invoice {o.bill}</Inline>.
                      </>
                    ) : isOver ? (
                      "Nothing is owed."
                    ) : (
                      "It goes on your invoice on the day it leaves."
                    )}
                  </Muted>
                </>
              )}
            </Stack>
          </Panel>
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        {o.status === "out"
          ? o.stopped.map((s) => {
              const says = w.stopServing(s, o.today);
              return (
                <Note key={`${s.coffee} ${s.roastedOn}`} kind="look" title={says.title} live={false}>
                  <span>
                    {says.text} {s.message ? `${shop} writes: “${s.message}” ` : ""}
                    {isSample ? "" : "You do not pay for it."}
                  </span>
                </Note>
              );
            })
          : null}
        {isOver ? (
          <Note kind="info" icon="x" title={title} live={false}>
            {why ? <span>{why}</span> : null}
            {o.takenOut.length > 0 ? <span>{NOT_SERVE}</span> : null}
          </Note>
        ) : (
          <Stack gap={14}>
            <Text as="p" strong size={20}>
              {title}
            </Text>
            <Timeline
              steps={[
                {
                  name: o.status === "asked" ? `${shop} says yes` : "Ordered",
                  detail:
                    o.status === "asked"
                      ? "You get an email with the answer. Nothing is owed before that."
                      : w.dayAndTime(o.createdAt, o.timeZone, o.today),
                  state: o.status === "asked" ? "next" : "done",
                },
                {
                  name: o.roastOn
                    ? `${o.status === "out" || o.roastOn < o.today ? "Roasted" : "Roasts"} ${w.day(o.roastOn, o.today)}`
                    : "Roasted",
                  detail: o.openUntil
                    ? `Orders close ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}`
                    : undefined,
                  state:
                    o.status === "out" || (o.roastOn !== null && o.roastOn < o.today)
                      ? "done"
                      : o.status === "asked"
                        ? "later"
                        : "next",
                },
                {
                  name:
                    o.status === "out" && o.outAt
                      ? w.wentOutSays(o.getsThere, o.outAt, o.timeZone, o.today)
                      : (leaves ?? "On its way"),
                  detail: o.tracking ? (
                    <Inline to={w.tracking(o.tracking)}>USPS {o.tracking}</Inline>
                  ) : undefined,
                  state: o.status === "out" ? "done" : "later",
                },
              ]}
            />
          </Stack>
        )}
        {!isOver && o.takenOut.length > 0 ? (
          <Note kind="look" title="Something of it does not come" live={false}>
            <span>
              {o.takenOut.map((t) => w.takenOut(t, o.today)).join(" ")} {NOT_SERVE}
            </span>
          </Note>
        ) : null}
        <OrderSteps company={company} order={o} />
        <Facts
          rows={[
            o.kind !== "order" && ["What it is", w.ORDER_KINDS[o.kind]],
            o.event && ["For", w.sentence(w.eventSays(o.event, o.today))],
            ["Grind", w.sentence(w.grind(o.grind))],
            [
              o.getsThere === "pickup" ? "You pick it up" : "Goes to",
              o.getsThere === "pickup"
                ? `At ${o.shop.name}`
                : `${o.shipTo.recipient}, ${o.shipTo.street}${o.shipTo.unit ? `, ${o.shipTo.unit}` : ""}, ${o.shipTo.city}, ${o.shipTo.region} ${o.shipTo.postalCode}`,
            ],
            o.words !== null && ["Your words", o.words],
          ]}
        />
      </Stack>
    </Split>
  );
}
