import { getCost, getReceipt, getRegularCosts } from "@eightblocks/contracts";
import { Split } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { CostForm } from "../../../../../src/numbers/cost-form";
import { ReceiptPaper } from "../../../../../src/numbers/receipt-paper";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Add a cost" };

/** One payment (Web 17.2), typed, read from a receipt, or changed. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ id?: string; receipt?: string }>;
}) {
  const { slug } = await params;
  const { id, receipt: receiptId } = await searchParams;
  const work = await workFor(slug, "costs/add");
  only(leads(work));
  const here = paths.shop(slug, "costs/add", { id, receipt: receiptId });
  const [old, { rows, own }] = await Promise.all([
    id ? askForPage(getCost, { params: { shop: slug, id } }, here) : null,
    askForPage(getRegularCosts, { params: { shop: slug } }, here),
  ]);
  // A payment that has its receipt shows it beside the numbers.
  const paper = old ? old.receiptId : receiptId;
  const receipt = paper ? await askForPage(getReceipt, { params: { shop: slug, id: paper } }, here) : null;
  const form = (
    <CostForm
      key={id ?? receiptId ?? "new"}
      shop={slug}
      today={work.today}
      cost={
        old ?? {
          id: null,
          paidOn: receipt?.paidOn ?? work.today,
          paidTo: receipt?.paidTo ?? "",
          category: receipt?.category ?? null,
          cents: receipt?.cents ?? null,
          note: null,
          lastsYears: null,
          regularId: null,
          receiptId: receipt?.id ?? null,
        }
      }
      regular={[...rows, ...own].map((r) => ({ id: r.id, name: r.name, category: r.category }))}
      noPhoto={receipt !== null}
      onPaper={receipt?.foreign ?? null}
    />
  );
  return (
    <ShopPage work={work} on="Costs" back="costs" title={old ? old.paidTo : "Add a cost"}>
      {receipt ? (
        <Split width={380} gap={[24, 56]} side={<ReceiptPaper url={receipt.url} isPdf={receipt.isPdf} />}>
          {form}
        </Split>
      ) : (
        form
      )}
    </ShopPage>
  );
}
