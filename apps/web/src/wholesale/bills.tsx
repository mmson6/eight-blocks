import type { WholesaleBills, Work } from "@eightblocks/contracts";
import { ButtonLink, Inline, Muted, Stack, State, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { billTone } from "../business/bill-tone";
import { paths } from "../paths";
import { leads } from "../server/work";
import { BillButton } from "./bill-steps";

/** The invoices of a shop, late ones first, with its part of ours (Web 13.7). */
export function ShopBills({ work, bills }: { readonly work: Work; readonly bills: WholesaleBills["bills"] }) {
  const { slug } = work;
  if (bills.length === 0) {
    return (
      <Muted as="p" size={16}>
        None yet. A delivery stands on an invoice from the moment you say that it went out.
      </Muted>
    );
  }
  const taxed = bills.find((b) => b.taxCents > 0 && b.status !== "paid") ?? bills.find((b) => b.taxCents > 0);
  return (
    <Stack gap={20}>
      <Table
        caption="Invoices"
        columns={[
          { name: "Invoice", width: "12%" },
          { name: "Account", width: "27%" },
          { name: "Amount", right: true, width: "13%" },
          { name: "Due", width: "11%" },
          { name: "Status", width: "19%" },
          { name: <span className="sr-only">What you can do</span>, right: true },
        ]}
        rows={bills.map((b) => {
          const tone = billTone(b);
          const who = b.month ? `${b.company}, ${w.billName(b)}` : b.company;
          const state = b.status === "on_its_way" && !b.payHere ? "They sent it" : w.billState(b);
          const to = paths.shop(slug, `wholesale/invoices/${b.number}`);
          const button =
            b.mayRemind && leads(work) ? (
              <BillButton key="do" shop={slug} number={b.number} what="remind" name={b.company} />
            ) : (
              <ButtonLink key="do" look="second" small to={to} label={`Open ${b.number}, ${b.company}`}>
                Open
              </ButtonLink>
            );
          return {
            key: b.number,
            cells: [
              <Inline key="n" to={to}>
                {b.number}
              </Inline>,
              who,
              w.usd(b.totalCents),
              w.monthDay(b.dueOn, work.today),
              <State key="s" {...(tone ? { tone } : {})}>
                {state}
              </State>,
              button,
            ],
            phone: {
              title: <Inline to={to}>{who}</Inline>,
              sub: `${b.number}. ${state}${b.status === "paid" ? "" : `, due ${w.monthDay(b.dueOn, work.today)}`}`,
              value: w.usd(b.totalCents),
              action: button,
            },
          };
        })}
      />
      <Muted size={15} as="p">
        {taxed
          ? `${taxed.company} drinks the coffee, so ${w.usd(taxed.taxCents)} of its invoice ${taxed.number} is sales tax. `
          : ""}
        Whoever sells your coffee on pays none, if you hold the certificate.{" "}
        <Inline to={paths.shop(slug, "tax")}>Who buys wholesale from you</Inline>
        {bills.some((b) => b.payHere)
          ? ". Invoices of accounts that found you here come from us, and your part arrives with the payout after they have paid."
          : "."}
      </Muted>
      {bills.some((b) => b.late > 0) ? (
        <Muted size={14} as="p">
          We remind them by ourselves 3 and 10 days after the due day. You can send one more every three days.
        </Muted>
      ) : null}
    </Stack>
  );
}
