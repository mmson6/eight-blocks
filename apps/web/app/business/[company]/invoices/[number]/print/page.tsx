import { getBusinessBill } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { InvoicePaper } from "../../../../../../src/business/invoice-paper";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { visitor } from "../../../../../../src/server/visitor";
import { PaperPage } from "../../../../../../src/work/paper";

interface Props {
  readonly params: Promise<{ company: string; number: string }>;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Invoice ${(await params).number}` };
}

export default async function Page({ params }: Props) {
  const { company: slug, number } = await params;
  const here = `invoices/${number}`;
  const b = await askForPage(
    getBusinessBill,
    { params: { company: slug, number } },
    paths.business(slug, `${here}/print`),
  );
  const { company: us } = await visitor();
  const [shop] = b.shops;
  return (
    <PaperPage back={paths.business(slug, here)}>
      <InvoicePaper
        bill={b}
        from={
          b.payHere || !shop
            ? {
                name: "Eight Blocks",
                lines: [us.address, us.email],
                note: `For coffee of ${b.shops.map((s) => s.name).join(", ")}`,
              }
            : { name: shop.name, lines: [shop.address, shop.phone], note: null }
        }
        to={{ name: b.company.name, address: b.company.address }}
      />
    </PaperPage>
  );
}
