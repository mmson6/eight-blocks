import { CustomersToShow, listCustomers } from "@eightblocks/contracts";
import { ButtonLink, Icon } from "@eightblocks/ui";
import type { Metadata } from "next";
import { CustomerList } from "../../../../src/customers/customer-list";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type Words, word } from "../../../../src/server/order";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Customers" };

/** Who buys here (Web 13.1). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const work = await workFor(slug, "customers");
  only(leads(work));
  const show = CustomersToShow.catch("all").parse(await word(searchParams, "show"));
  const from = Math.max(0, Math.trunc(Number(await word(searchParams, "from")) || 0));
  const list = await askForPage(
    listCustomers,
    { params: { shop: slug }, query: { show, from } },
    paths.shop(slug, "customers"),
  );
  return (
    <ShopPage
      work={work}
      on="Customers"
      title="Customers"
      sub="You see full contact details for customers you brought"
      actions={
        list.counts.yours > 0 ? (
          <ButtonLink look="second" small to={paths.shop(slug, "customers/csv")} outside>
            <Icon name="down" size={18} />
            Download yours
          </ButtonLink>
        ) : null
      }
    >
      <CustomerList shop={slug} list={list} show={show} from={from} />
    </ShopPage>
  );
}
