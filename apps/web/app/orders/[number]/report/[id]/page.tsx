import { getReport, listCoffees } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SitePage } from "../../../../../src/frames/site";
import { type Instead, ReportPage } from "../../../../../src/orders/report-page";
import { paths } from "../../../../../src/paths";
import { ask, askForPage } from "../../../../../src/server/api";
import { orderFor } from "../../../../../src/server/order";

export const metadata: Metadata = { title: "Your report", robots: { index: false } };

export default async function Page({ params }: { readonly params: Promise<{ number: string; id: string }> }) {
  const { number, id } = await params;
  const order = await orderFor(number, `report/${id}`);
  const report = await askForPage(
    getReport,
    { params: { number: order.number, id } },
    paths.order(number, `report/${id}`),
  );
  if (report.state.is === "they_choose") redirect(paths.order(number));
  let instead: Instead | null = null;
  if (report.suggest) {
    const market = order.shop.market;
    const found = await ask(listCoffees, { query: { market, taste: report.suggest, count: 8 } }).catch(
      () => null,
    );
    const off = report.answers.off as keyof typeof w.INSTEAD;
    const not = order.items.map((i) => i.slug);
    instead = found && {
      title: w.INSTEAD[off] ?? "Closer to your taste",
      coffees: found.coffees.filter((c) => !not.includes(c.slug)).slice(0, 3),
      market,
      all: paths.coffees(market, { taste: report.suggest }),
    };
  }
  return (
    <SitePage on="Orders" back={paths.order(number)}>
      <ReportPage order={order} report={report} instead={instead} />
    </SitePage>
  );
}
