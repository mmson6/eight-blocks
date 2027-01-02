import { getSalesTax } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { FiledForm } from "../../../../../src/numbers/filed-form";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Sales tax, filed" };

/** When it was filed, and the number that proves it (Web 17.6). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ from?: string }>;
}) {
  const { slug } = await params;
  const { from } = await searchParams;
  const work = await workFor(slug, "tax/filed");
  only(work.can.manager);
  const p = await askForPage(
    getSalesTax,
    { params: { shop: slug }, query: from && /^\d{4}-\d\d-\d\d$/.test(from) ? { from } : {} },
    paths.shop(slug, "tax/filed", { from }),
  );
  if (!p.ready || !p.isOver) notFound();
  return (
    <ShopPage work={work} on="Tax" back="tax" title="Filed?" sub={w.sentence(w.period(p.from, p.until))}>
      <FiledForm
        shop={slug}
        today={work.today}
        from={p.from}
        until={p.until}
        dueOn={p.dueOn}
        toPay={p.toPay}
        filed={p.filed}
        next={p.next}
        back={paths.shop(slug, "tax", from ? { from } : {})}
      />
    </ShopPage>
  );
}
