import { findCustomers } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { CustomerList } from "../../../src/ours/customers";
import { paths } from "../../../src/paths";
import { type Words, word } from "../../../src/server/order";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Customers" };

export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const q = (await word(searchParams, "q"))?.trim().slice(0, 80) ?? "";
  const found = await askOurs(findCustomers, { query: q ? { q } : {} }, paths.admin("customers", { q }));
  return (
    <OursPage on="Customers" title="Customers">
      <CustomerList q={q} found={found} />
    </OursPage>
  );
}
