import { getPayoutYear } from "@eightblocks/contracts";
import { Icon, Muted, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { YEAR_COLUMNS, yearTotals } from "../../../../../../src/money/money-words";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { only, seesMoney, workFor } from "../../../../../../src/server/work";
import { PrintPage } from "../../../../../../src/work/buttons";

export const metadata: Metadata = { title: "The year for your accountant" };

/** Month by month, to print or to save as a PDF (Web 9.1). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; year: string }> }) {
  const { slug, year } = await params;
  if (!/^20\d\d$/.test(year)) notFound();
  const here = `payouts/year/${year}`;
  const work = await workFor(slug, here);
  only(seesMoney(work));
  const y = await askForPage(
    getPayoutYear,
    { params: { shop: slug, year: Number(year) } },
    paths.shop(slug, here),
  );
  const all = yearTotals(y.months);
  // Most roasters have no business that pays here.
  const columns = YEAR_COLUMNS.filter((c) => c.key !== "businessesCents" || all.businessesCents !== 0);
  const line = (m: typeof all) => columns.map((c) => w.usd(c.minus && m[c.key] !== 0 ? -m[c.key] : m[c.key]));
  const soldIn = (m: Pick<typeof all, "orders" | "coffeeCents" | "businessesCents">) =>
    [
      w.count(m.orders, "order"),
      `sold ${w.usd(m.coffeeCents)}`,
      ...(m.businessesCents !== 0 ? [`${w.usd(m.businessesCents)} from businesses`] : []),
    ].join(", ");
  // From the first month with an order to this one.
  const first =
    y.months.find((m) => m.grossCents !== 0 || m.toBankCents !== 0)?.month ?? work.today.slice(0, 7);
  const seen = y.months.filter((m) => m.month >= first && m.month <= work.today.slice(0, 7));
  return (
    <ShopPage
      work={work}
      on="Payouts"
      back="payouts"
      title={`${y.year}, month by month`}
      sub={y.shop.legalName ?? y.shop.name}
      actions={
        <>
          <a className="btn btn--second btn--small" href={paths.shop(slug, `${here}/csv`)}>
            <Icon name="down" size={18} />
            CSV
          </a>
          <PrintPage look="second" small>
            Print or save as PDF
          </PrintPage>
        </>
      }
    >
      <Stack gap={22} className="paper-table">
        <Table
          caption={`${y.year}, month by month`}
          columns={[
            { name: "Month" },
            { name: "Orders", right: true },
            ...columns.map((c) => ({ name: c.name, right: true })),
          ]}
          rows={seen.map((m) => ({
            key: m.month,
            cells: [w.monthName(`${m.month}-01`), m.orders, ...line(m)],
            phone: {
              title: w.monthName(`${m.month}-01`),
              sub: soldIn(m),
              value: w.usd(m.toBankCents),
              under: "to your bank",
            },
          }))}
          foot={["Together", all.orders, ...line(all)]}
          // The last column is the 1099-K. On a phone each month says what reached the bank, and so does the last line.
          phoneFoot={{ title: "Together", sub: soldIn(all), value: w.usd(all.toBankCents) }}
        />
        <Stack gap={10} className="narrow-tool">
          <Muted as="p">
            A month holds the payouts that reached your bank in it. Sales tax and the 1099-K go by the day of
            the order.
          </Muted>
          <Muted as="p">
            <strong>The 1099-K</strong> is a tax form about card payments. Stripe sends it to you and to the
            tax office in January if the law asks for one, and in some states a small shop gets one too. It
            counts everything customers paid for your orders, with shipping and tax, before any fee came off.
            So it is always more than what reached your bank. The difference is what selling here cost you,
            and your accountant takes it off.
          </Muted>
        </Stack>
      </Stack>
    </ShopPage>
  );
}
