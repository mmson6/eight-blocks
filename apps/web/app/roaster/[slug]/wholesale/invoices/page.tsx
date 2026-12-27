import { listWholesaleBills } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";
import { ShopBills } from "../../../../../src/wholesale/bills";
import { WholesaleTabs } from "../../../../../src/wholesale/tabs";

export const metadata: Metadata = { title: "Invoices" };

/** What cafés and offices owe (Web 13.7). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "wholesale/invoices");
  only(seesMoney(work));
  const { bills } = await askForPage(
    listWholesaleBills,
    { params: { shop: slug } },
    paths.shop(slug, "wholesale/invoices"),
  );
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      {...(work.role === "accountant" ? {} : { back: "wholesale" })}
      title="Invoices"
    >
      <WholesaleTabs work={work} on="invoices" />
      <ShopBills work={work} bills={bills} />
    </ShopPage>
  );
}
