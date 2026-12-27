import { getCost, getSources } from "@eightblocks/contracts";
import { Inline, Muted, P, Row, Stack, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { SendReceipt } from "../../../../../src/numbers/send-receipt";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";
import { CopyButton } from "../../../../../src/setup/copy-button";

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
  const here = paths.shop(slug, "costs/receipt", { cost: costId });
  const [cost, { costsAddress }] = await Promise.all([
    costId ? askForPage(getCost, { params: { shop: slug, id: costId } }, here) : null,
    askForPage(getSources, { params: { shop: slug } }, here),
  ]);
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
        {costsAddress && !cost ? (
          <Stack gap={12} as="section" style={{ maxWidth: 620, marginTop: 24 }}>
            <Title>It came by email?</Title>
            <P>
              Forward it, or give your suppliers this address. Every PDF and photo in the email waits on your
              costs page until you say yes.
            </P>
            <Row gap={12} wrap>
              <Text strong className="t--break">
                {costsAddress}
              </Text>
              <CopyButton text={costsAddress}>Copy the address</CopyButton>
            </Row>
          </Stack>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
