import { getBuyerPaper, getSalesTax } from "@eightblocks/contracts";
import { ButtonLink } from "@eightblocks/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { BuyerForm } from "../../../../../src/numbers/buyer-form";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Who buys wholesale" };

/** One café or office (Web 17.5). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ id?: string; paper?: string }>;
}) {
  const { slug } = await params;
  const { id, paper: said } = await searchParams;
  const work = await workFor(slug, "tax/buyer");
  only(leads(work));
  const here = paths.shop(slug, "tax/buyer", { id });
  const p = await askForPage(getSalesTax, { params: { shop: slug }, query: {} }, here);
  if (!p.ready) notFound();
  const buyer = p.buyers.find((b) => b.id === id) ?? null;
  if (id && !buyer) notFound();
  const paper = buyer?.hasPaper
    ? await askForPage(getBuyerPaper, { params: { shop: slug, id: buyer.id } }, here)
    : null;
  return (
    <ShopPage
      work={work}
      on="Tax"
      back="tax"
      title={buyer?.name ?? "Who buys wholesale"}
      actions={
        paper ? (
          <ButtonLink look="second" small outside to={paper.url}>
            Open the certificate
          </ButtonLink>
        ) : null
      }
    >
      <BuyerForm
        key={buyer?.id ?? "new"}
        shop={slug}
        today={work.today}
        buyer={buyer}
        paperIsHere={said === "here"}
        resaleForm={p.form.resale}
        period={{ from: p.from, until: p.until }}
        back={paths.shop(slug, "tax")}
      />
    </ShopPage>
  );
}
