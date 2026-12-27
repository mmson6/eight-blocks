import { listBusinessAccounts } from "@eightblocks/contracts";
import { ButtonLink, Icon } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { site } from "../../../../src/server/site";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { Accounts, Begin } from "../../../../src/wholesale/accounts";

export const metadata: Metadata = { title: "Wholesale" };

/** Cafés and offices that buy 5 lb bags (Web 13.4). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "wholesale");
  only(leads(work));
  const page = await askForPage(
    listBusinessAccounts,
    { params: { shop: slug } },
    paths.shop(slug, "wholesale"),
  );
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      title="Wholesale"
      sub={page.offer ? undefined : "5 lb bags for cafés, offices, and shops"}
      actions={
        page.offer ? (
          <ButtonLink small to={paths.shop(slug, "wholesale/accounts/new")}>
            <Icon name="plus" size={18} />
            Add an account
          </ButtonLink>
        ) : null
      }
    >
      {page.offer ? (
        <Accounts work={work} page={page} site={await site()} />
      ) : (
        <Begin shop={slug} rates={page.ratesNow} />
      )}
    </ShopPage>
  );
}
