import { getCost } from "@hereabouts/contracts";
import { Inline, Muted, P, Stack } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { SendReceipt } from "../../../../../src/numbers/send-receipt";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "A photo of a receipt" };

/** A photo or a PDF of a receipt (Web 17.3). `cost`: the payment it belongs to, if somebody came from there. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ cost?: string }>;
}) {
  const { slug } = await params;
  const { cost: costId } = await searchParams;
  const work = await workFor(slug, "costs/receipt");
  only(leads(work));
  const cost = costId
    ? await askForPage(
        getCost,
        { params: { shop: slug, id: costId } },
        paths.shop(slug, "costs/receipt", { cost: costId }),
      )
    : null;
  return (
    <ShopPage
      work={work}
      on="Costs"
      back="costs"
      title="A photo of a receipt"
      sub={cost ? `For ${cost.paidTo}, ${w.monthDay(cost.paidOn)}, ${w.usd(cost.cents)}` : undefined}
    >
      <Stack gap={24}>
        <P style={{ maxWidth: 620 }}>
          Lay it flat, with the whole paper in the picture. A computer reads who got the money, the day, and
          the amount. Nothing is saved as a cost before you say yes.
        </P>
        <SendReceipt shop={slug} cost={cost?.id} />
        <Muted>
          No receipt? <Inline to={paths.shop(slug, "costs/add")}>Type the payment</Inline>
        </Muted>
      </Stack>
    </ShopPage>
  );
}
