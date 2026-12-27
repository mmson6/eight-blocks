import { getArrived, getReceipt } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { ArrivedForm } from "../../../../../../src/numbers/arrived-form";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Green arrived" };

/** Green stands in the shop (Web 16.8), typed or read from an invoice. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ lot?: string; receipt?: string; line?: string }>;
}) {
  const { slug } = await params;
  const { lot, receipt: receiptId, line } = await searchParams;
  const work = await workFor(slug, "ahead/green/arrived");
  only(leads(work));
  const here = paths.shop(slug, "ahead/green/arrived", { lot, receipt: receiptId, line });
  const [p, receipt] = await Promise.all([
    askForPage(getArrived, { params: { shop: slug } }, here),
    receiptId ? askForPage(getReceipt, { params: { shop: slug, id: receiptId } }, here) : null,
  ]);
  const n = Number(line ?? 0);
  const read = receipt?.green[n];
  const invoice =
    receipt && read
      ? {
          receiptId: receipt.id,
          seller: receipt.paidTo,
          on: receipt.paidOn,
          name: read.name,
          pounds: read.pounds,
          centsPerLb: read.centsPerLb,
          currency: receipt.foreign?.currency ?? null,
          next:
            n + 1 < receipt.green.length
              ? paths.shop(slug, "ahead/green/arrived", { receipt: receipt.id, line: String(n + 1) })
              : null,
        }
      : null;
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      back="ahead/green"
      title="Green arrived"
      sub={
        receipt && receipt.green.length > 1
          ? `Coffee ${n + 1} of ${receipt.green.length} on this invoice`
          : undefined
      }
    >
      <ArrivedForm
        key={`${receipt?.id ?? ""} ${n}`}
        shop={slug}
        page={p}
        lot={lot ?? read?.lotId ?? null}
        invoice={invoice}
        back={paths.shop(slug, "ahead/green")}
      />
    </ShopPage>
  );
}
