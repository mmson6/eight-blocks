import { listBusinessBills } from "@eightblocks/contracts";
import { ButtonLink, Muted, Stack, State, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { billTone } from "../../../../src/business/bill-tone";
import { BusinessPage } from "../../../../src/frames/business";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type CompanyParams, companyFor } from "../../../../src/server/business";

export const metadata: Metadata = { title: "Invoices" };

/** Web 13.14 */
export default async function Page({ params }: CompanyParams) {
  const { company: slug } = await params;
  const company = await companyFor(slug, "invoices");
  const { bills, bank } = await askForPage(
    listBusinessBills,
    { params: { company: slug } },
    paths.business(slug, "invoices"),
  );
  const theirs = bills.filter((b) => !b.payHere);
  return (
    <BusinessPage company={company} on="Invoices" title="Invoices">
      <Stack gap={18}>
        {bills.length === 0 ? (
          <Muted as="p" size={16}>
            None yet. Coffee stands on an invoice from the day it leaves the roaster.
          </Muted>
        ) : (
          <Table
            caption="Invoices"
            columns={[
              { name: "Invoice", width: "20%" },
              { name: "For", width: "28%" },
              { name: "Amount", right: true, width: "13%" },
              { name: "Due", width: "11%" },
              { name: "Status", width: "16%" },
              { name: <span className="sr-only">What you can do</span>, right: true },
            ]}
            rows={bills.map((b) => {
              const name = w.billName(b);
              const shops = w.list(b.shops.map(w.shortShop));
              const tone = billTone(b);
              const pays = b.payHere && (b.status === "open" || b.status === "due");
              const button = (
                <ButtonLink
                  key="open"
                  look="second"
                  small
                  to={paths.business(slug, `invoices/${b.number}`)}
                  label={`${pays ? "Pay now" : "Open"}: ${name}, ${shops}`}
                >
                  {pays ? "Pay now" : "Open"}
                </ButtonLink>
              );
              return {
                key: b.number,
                cells: [
                  <span key="name" className="stack" style={{ gap: 2 }}>
                    {name}
                    <Muted size={14}>{b.number}</Muted>
                  </span>,
                  shops,
                  w.usd(b.totalCents),
                  w.monthDay(b.dueOn, company.today),
                  <State key="state" {...(tone ? { tone } : {})}>
                    {w.billState(b)}
                  </State>,
                  button,
                ],
                phone: {
                  title: name,
                  sub: `${shops}. ${b.status === "paid" ? "Paid" : b.late > 0 ? `${w.count(b.late, "day")} late` : `${w.billState(b)}, due ${w.monthDay(b.dueOn, company.today)}`}`,
                  value: w.usd(b.totalCents),
                  action: button,
                },
              };
            })}
          />
        )}
        <Muted size={14} as="p">
          One invoice a month, for all your roasters together, with the sales tax in it. Pay by bank transfer
          ({w.bankFeeSays(bank)}, paid by the roaster) or card.
          {theirs.length > 0
            ? ` ${w.list([...new Set(theirs.flatMap((b) => b.shops))].map(w.shortShop))} ${new Set(theirs.flatMap((b) => b.shops)).size === 1 ? "sends its own, and you pay it" : "send their own, and you pay them"} the way you always have.`
            : ""}
        </Muted>
      </Stack>
    </BusinessPage>
  );
}
