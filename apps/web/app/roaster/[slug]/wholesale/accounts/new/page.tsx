import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";
import { AddAccount } from "../../../../../../src/wholesale/add-account";

export const metadata: Metadata = { title: "Add an account" };

/** A café or an office that buys from the shop already. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "wholesale/accounts/new");
  only(leads(work));
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      back="wholesale"
      title="Add an account"
      sub="Somebody who buys from you already. It costs you nothing"
    >
      <AddAccount shop={slug} name={work.name} region={work.region} today={work.today} />
    </ShopPage>
  );
}
