import { getWholesaleBill } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { InvoicePaper } from "../../../../../../../src/business/invoice-paper";
import { paths } from "../../../../../../../src/paths";
import { askForPage } from "../../../../../../../src/server/api";
import { only, seesMoney, workFor } from "../../../../../../../src/server/work";
import { PaperPage } from "../../../../../../../src/work/paper";

interface Props {
  readonly params: Promise<{ slug: string; number: string }>;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Invoice ${(await params).number}` };
}

export default async function Page({ params }: Props) {
  const { slug, number } = await params;
  const here = `wholesale/invoices/${number}`;
  const work = await workFor(slug, `${here}/print`);
  only(seesMoney(work));
  const b = await askForPage(
    getWholesaleBill,
    { params: { shop: slug, number } },
    paths.shop(slug, `${here}/print`),
  );
  // An invoice of ours goes to the business from us. A shop has no paper of it.
  only(!b.payHere);
  return (
    <PaperPage back={paths.shop(slug, here)}>
      <InvoicePaper
        bill={b}
        from={{ name: b.shop.name, lines: [b.shop.address, b.shop.phone], note: null }}
        to={{ name: b.company, address: b.address }}
      />
    </PaperPage>
  );
}
