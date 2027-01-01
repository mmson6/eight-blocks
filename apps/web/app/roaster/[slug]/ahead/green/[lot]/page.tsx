import { getLot } from "@eightblocks/contracts";
import { ButtonLink, Halves, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { Arrivals, GoesInto, HowMuch, PricesPaid, WhereItWent } from "../../../../../../src/numbers/one-lot";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Green coffee" };

/** One green coffee: what is there, what it cost, where it went (Web 16.6). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; lot: string }> }) {
  const { slug, lot } = await params;
  const here = `ahead/green/${lot}`;
  const work = await workFor(slug, here);
  only(seesMoney(work));
  const l = await askForPage(getLot, { params: { shop: slug, id: lot } }, paths.shop(slug, here));
  const to = (page: string) => paths.shop(slug, page);
  const bought = [l.code && `Lot ${l.code}`, l.supplier && `from ${l.supplier.name}`].filter(Boolean);
  const about = [l.harvest && `Harvested ${l.harvest}`, bought.join(" ")].filter(Boolean).join(". ");
  const mayChange = leads(work);
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      back="ahead/green"
      title={l.name}
      sub={about ? `${w.sentence(about)}.` : undefined}
      actions={
        mayChange ? (
          <>
            <ButtonLink look="second" small to={to("ahead/green/count")}>
              Count again
            </ButtonLink>
            <ButtonLink look="second" small to={to(`${here}/edit`)}>
              Edit
            </ButtonLink>
          </>
        ) : null
      }
    >
      <Stack gap={[40, 60]}>
        <HowMuch lot={l} count={mayChange ? to("ahead/green/count") : null} />
        {l.prices.length > 0 || l.trail ? (
          <Halves>
            {l.prices.length > 0 ? <PricesPaid lot={l} today={work.today} /> : null}
            {l.trail ? <WhereItWent trail={l.trail} /> : null}
          </Halves>
        ) : null}
        {l.prices.length > 0 ? <Arrivals lot={l} shop={slug} mayCorrect={mayChange} /> : null}
        {l.into.length > 0 ? <GoesInto lot={l} shop={slug} /> : null}
        {!l.isLast && mayChange && l.onHandLb !== null ? (
          <Row>
            <ButtonLink look="second" to={paths.shop(slug, "ahead/green/order", { lot: l.id })}>
              Order more
            </ButtonLink>
          </Row>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
