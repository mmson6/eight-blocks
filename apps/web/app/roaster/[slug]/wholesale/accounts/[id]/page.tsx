import { getBusinessAccount } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../../src/server/work";
import { Account } from "../../../../../../src/wholesale/account";

export const metadata: Metadata = { title: "Wholesale account" };

/** One café or office: who it is, how it pays, its certificate, its orders and invoices. */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const here = `wholesale/accounts/${id}`;
  const work = await workFor(slug, here);
  only(leads(work));
  only(/^[0-9a-f-]{36}$/.test(id));
  const account = await askForPage(
    getBusinessAccount,
    { params: { shop: slug, id } },
    paths.shop(slug, here),
  );
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      back="wholesale"
      title={account.company.name}
      sub={w.companyKind(account.company.kind, account.company.drinkers)}
    >
      <Account work={work} account={account} />
    </ShopPage>
  );
}
