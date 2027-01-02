import { getBusinessBill } from "@eightblocks/contracts";
import { ButtonLink, Icon } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { BillOfBusiness } from "../../../../../src/business/one-bill";
import { BusinessPage } from "../../../../../src/frames/business";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { companyFor } from "../../../../../src/server/business";

interface Props {
  readonly params: Promise<{ company: string; number: string }>;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Invoice ${(await params).number}` };
}

/** One invoice: what is on it, and paying it. */
export default async function Page({ params }: Props) {
  const { company: slug, number } = await params;
  const here = `invoices/${number}`;
  const company = await companyFor(slug, here);
  const bill = await askForPage(
    getBusinessBill,
    { params: { company: slug, number } },
    paths.business(slug, here),
  );
  return (
    <BusinessPage
      company={company}
      on="Invoices"
      back="invoices"
      title={`Invoice ${bill.number}`}
      sub={`${w.billName(bill)}, ${w.list(bill.shops.map((s) => s.name))}`}
      actions={
        bill.state.is === "grows" ? null : (
          <ButtonLink look="second" small to={paths.business(slug, `${here}/print`)}>
            <Icon name="print" size={18} />
            Print or PDF
          </ButtonLink>
        )
      }
    >
      <BillOfBusiness company={slug} bill={bill} today={company.today} />
    </BusinessPage>
  );
}
