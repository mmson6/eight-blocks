import type { Order } from "@eightblocks/contracts";
import { placeOf } from "@eightblocks/core/live";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { StaleLine } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { Timeline } from "@eightblocks/phone/kit/timeline";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { openReports } from "./open-reports";
import { stopRow } from "./stopped";
import type { useOrder } from "./use-order";
import { coffeesOf, nameOf, zoneOf } from "./words";

/** "Where is my refund?" (App 5.34) */
export function MoneyBack({
  order: o,
  page,
}: {
  readonly order: Order;
  readonly page: ReturnType<typeof useOrder>;
}) {
  const back = o.refunds.filter((r) => r.status !== "failed");
  const total = back.reduce((n, r) => n + r.amountCents, 0);
  const last = back.at(-1);
  const closed = w.closedCard(o);
  const untold = w.untoldDanger(o);
  // The money may be back, and the bag still stands in their kitchen.
  const first = [
    ...(untold
      ? [<Row key="untold" icon="warning" sign="red" title={untold.title} sub={untold.text} />]
      : []),
    ...o.stops.filter((s) => s.kind === "safety" && !s.fineAgain).map((s) => stopRow(o, s)),
    ...openReports(o),
  ];
  const warning = first.length > 0 ? <Rows>{first}</Rows> : null;
  const what = (
    <Rows>
      <Row
        strong
        picture={o.items[0] ? <Thumb look={o.items[0].look} /> : undefined}
        title={coffeesOf(o.items)}
        sub={placeOf(o.state).is === "cancelled" ? "Cancelled" : "Refunded"}
        {...(o.replaces ? {} : { end: w.usd(o.money.totalCents), to: paths.receipt(o.number) })}
      />
    </Rows>
  );
  if (!last)
    return (
      <Page title="This order was cancelled" sub={nameOf(o)} home={paths.orders} onRefresh={page.refetch}>
        <StaleLine of={page} />
        {warning}
        <T k="body" tone="soft">
          {o.replaces
            ? `It was for ${o.replaces}, and free. The money for that one goes back to your card.`
            : closed.length > 0
              ? closed.join(" ")
              : "There is nothing to pay."}
        </T>
        {what}
      </Page>
    );
  // The bank has it at once. On the statement it stands days later, and we never see that day.
  const isThere = last.statementBy < o.today;
  const isSent = last.status !== "waiting";
  const at = (m: string) => w.dayAndTime(m, zoneOf(o), o.today);
  const by = w.day(last.statementBy, o.today);
  const isMine = last.reason === "cancelled" || last.reason === "customer_cancelled";
  return (
    <Page
      title={isThere ? `${w.usd(total)} went back` : `${w.usd(total)} is on its way back`}
      sub={w.sentence(w.toCard(o.payment.card))}
      home={paths.orders}
      onRefresh={page.refetch}
    >
      <StaleLine of={page} />
      {warning}
      <Timeline
        steps={[
          {
            name: isMine
              ? "You cancelled"
              : last.reason === "gift_unanswered" && o.gift
                ? `${w.friendOf(o.gift)} did not answer`
                : "The order ended",
            detail: at(last.at),
            state: "done",
          },
          {
            name: "We sent it to your bank",
            detail: isSent ? at(last.at) : "In a few minutes",
            state: isSent ? "done" : "next",
          },
          {
            name: "On your statement",
            detail: isThere ? `Since ${by}, at the latest` : `By ${by}. Your bank decides the day`,
            state: isThere ? "done" : isSent ? "next" : "later",
          },
        ]}
      />
      {what}
      {(closed.length > 0
        ? closed
        : ["Is the card closed? The money still goes to that bank, and they pass it on to you."]
      ).map((line) => (
        <T key={line} tone="soft">
          {line}
        </T>
      ))}
      <Rows>
        <Row
          icon="help"
          sign="gray"
          title={isThere ? "It is not there" : `It is after ${w.monthDay(last.statementBy)}`}
          sub="We look for it with your bank"
          to={paths.problemOf(o.number, "payment")}
        />
      </Rows>
    </Page>
  );
}
