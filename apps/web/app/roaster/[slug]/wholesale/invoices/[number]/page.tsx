import { getWholesaleBill } from "@eightblocks/contracts";
import { ButtonLink, Icon } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { only, seesMoney, workFor } from "../../../../../../src/server/work";
import { ShopBill } from "../../../../../../src/wholesale/one-bill";

interface Props {
  readonly params: Promise<{ slug: string; number: string }>;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Invoice ${(await params).number}` };
}

export default async function Page({ params }: Props) {
  const { slug, number } = await params;
  const here = `wholesale/invoices/${number}`;
  const work = await workFor(slug, here);
  only(seesMoney(work));
  const bill = await askForPage(getWholesaleBill, { params: { shop: slug, number } }, paths.shop(slug, here));
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      back="wholesale/invoices"
      title={`Invoice ${bill.number}`}
      sub={`${bill.company}, ${w.billName(bill)}`}
      actions={
        bill.payHere ? null : (
          <ButtonLink look="second" small to={paths.shop(slug, `${here}/print`)}>
            <Icon name="print" size={18} />
            Print or PDF
          </ButtonLink>
        )
      }
    >
      <ShopBill work={work} bill={bill} />
    </ShopPage>
  );
}
