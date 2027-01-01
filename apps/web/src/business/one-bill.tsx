import type { BusinessBillPage } from "@eightblocks/contracts";
import { STOP_LATE_DAYS } from "@eightblocks/core/live";
import { Money, Muted, Note, P, Panel, SmallTitle, Split, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { PayBill, SentIt } from "./pay-bill";

type Bill = Pick<
  BusinessBillPage,
  "items" | "credits" | "coffeeCents" | "taxCents" | "totalCents" | "timeZone"
>;

/** What went out and stands on an invoice, delivery by delivery. A shop sees only its own. */
export function BillLines({
  bill: b,
  today,
  withShop,
}: {
  readonly bill: Bill;
  readonly today: string;
  readonly withShop: boolean;
}) {
  return (
    <Stack gap={14}>
      <Table
        caption="What is on it"
        columns={[
          { name: "Delivered", width: "20%" },
          { name: "Coffee", width: withShop ? "34%" : "54%" },
          ...(withShop ? [{ name: "Roaster", width: "24%" }] : []),
          { name: "Amount", right: true },
        ]}
        rows={b.items.map((i) => {
          const on = i.outAt ? w.day(w.dayAt(i.outAt, b.timeZone), today) : "";
          const what = i.lines.map((l) => `${l.name}, ${w.bagsOf(l.bags)}`).join("; ");
          return {
            key: i.order,
            cells: [on, what, ...(withShop ? [i.shop] : []), w.usd(i.coffeeCents)],
            phone: {
              title: what,
              sub: [on, withShop ? i.shop : null].filter(Boolean).join(", "),
              value: w.usd(i.coffeeCents),
            },
          };
        })}
      />
      <Money
        rows={[
          ...b.credits.map((c) => ({
            label: `Taken off order ${c.order}: ${c.because}`,
            value: `−${w.usd(c.coffeeCents)}`,
          })),
          { label: "Sales tax", value: b.taxCents > 0 ? w.usd(b.taxCents) : "None, it is resold" },
          { label: "Total", value: w.usd(b.totalCents), kind: "total" as const },
        ]}
      />
    </Stack>
  );
}

/** One invoice for the business that owes it (Web 13.14). */
export function BillOfBusiness({
  company,
  bill: b,
  today,
}: {
  readonly company: string;
  readonly bill: BusinessBillPage;
  readonly today: string;
}) {
  const [shop] = b.shops;
  const their = shop ? w.shortShop(shop.name) : "the roaster";
  const { state } = b;
  const isPaid = state.is === "paid";
  const due = `due ${w.day(b.dueOn, today)}`;
  return (
    <Split
      width={380}
      gap={[28, 56]}
      side={
        b.payment ? (
          <PayBill company={company} bill={b} payment={b.payment} />
        ) : !b.payHere && !isPaid && state.is !== "nothing_left" ? (
          <Panel>
            <Stack gap={12}>
              <SmallTitle as="h2">You pay {their}</SmallTitle>
              <P>{b.howToPay ?? `Pay it the way you always have. ${their} says here when it is there.`}</P>
              {shop?.address ? <Muted size={15}>{shop.address}</Muted> : null}
              {state.is === "due" || state.is === "late" ? (
                <SentIt company={company} number={b.number} shop={their} />
              ) : null}
            </Stack>
          </Panel>
        ) : (
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">{state.is === "on_its_way" ? "On its way" : "Nothing to do"}</SmallTitle>
              <Muted as="p">
                {isPaid
                  ? `${w.usd(b.totalCents)} arrived ${w.PAID_WITH[state.with]}. Thank you.`
                  : state.is === "on_its_way"
                    ? "A bank transfer takes about four workdays."
                    : w.NOTHING_LEFT}
              </Muted>
            </Stack>
          </Panel>
        )
      }
    >
      <Stack gap={[20, 26]}>
        {isPaid ? (
          <Note
            kind="calm"
            title={`Paid ${w.day(w.dayAt(state.at, b.timeZone), today)} ${w.PAID_WITH[state.with]}`}
            live={false}
          />
        ) : state.is === "on_its_way" ? (
          <Note kind="info" icon="clock" title="On its way" live={false}>
            <span>
              {b.payHere
                ? "Your bank is sending the money. We write to you when it is there, or if it does not get through."
                : `You said that it is paid. ${their} looks at its bank and says here when it is there.`}
            </span>
          </Note>
        ) : state.is === "late" ? (
          <Note kind="bad" title={w.lateSays(state)} live={false}>
            <span>
              It was due {w.day(b.dueOn, today)}.
              {b.payHere
                ? ` ${w.sentence(w.span(STOP_LATE_DAYS))} after that day, new orders wait until it is paid.`
                : ""}
            </span>
          </Note>
        ) : state.is === "nothing_left" ? null : (
          <Muted as="p" size={16}>
            {state.is === "grows"
              ? `It still grows this month, and is ${due}. You can pay what is on it now, and whatever comes later stands on the next one.`
              : w.sentence(due)}
          </Muted>
        )}
        <BillLines bill={b} today={today} withShop={b.shops.length > 1} />
      </Stack>
    </Split>
  );
}
