import { getBeans } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopPage } from "../../../../../../../src/frames/shop";
import { BlendForm } from "../../../../../../../src/numbers/blend-form";
import { paths } from "../../../../../../../src/paths";
import { askForPage } from "../../../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../../../src/server/work";

export const metadata: Metadata = { title: "What it is made of" };

/** "60% Brazil, 40% Sumatra" (Web 18.2) */
export default async function Page({
  params,
}: {
  readonly params: Promise<{ slug: string; coffee: string }>;
}) {
  const { slug, coffee: id } = await params;
  const here = `review/start/beans/${id}`;
  const work = await workFor(slug, here);
  only(leads(work));
  const p = await askForPage(getBeans, { params: { shop: slug } }, paths.shop(slug, here));
  const coffee = p.coffees.find((c) => c.id === id);
  if (!coffee) notFound();
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/start/beans"
      title={`What is in ${coffee.name}?`}
      sub="Then its beans cost what they cost you, and each green coffee is counted down by itself."
    >
      <BlendForm
        shop={slug}
        coffee={{ id: coffee.id, name: coffee.name }}
        parts={coffee.parts.map((x) => ({ lotId: x.lotId, percent: x.percent }))}
        lots={p.lots}
        back={paths.shop(slug, "review/start/beans")}
      />
    </ShopPage>
  );
}
