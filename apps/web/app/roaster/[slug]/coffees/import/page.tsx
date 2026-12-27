import {
  ButtonLink,
  Icon,
  Inline,
  Lined,
  Muted,
  P,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
} from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { StoreForm } from "../../../../../src/shelf/import-forms";

export const metadata: Metadata = { title: "Bring in your coffees" };

/** From their own store, from a file, or by hand (Web 8.4). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "coffees/import");
  only(leads(work));
  return (
    <ShopPage work={work} on="Coffees" back="coffees" title="Bring in your coffees">
      <Split
        width={320}
        gap={[28, 40]}
        side={
          <Panel>
            <Stack gap={10}>
              <SmallTitle as="h2">What happens</SmallTitle>
              <Muted as="p">Coffee comes in as drafts. Mugs, gear, and gift cards are skipped.</Muted>
              <Muted as="p">Nothing goes on sale until you publish it.</Muted>
              <Muted as="p">
                Afterwards we look at your store once a night and{" "}
                <Inline to={paths.shop(slug, "coffees/changed")}>show you what changed</Inline>. Nothing
                changes here without your yes.
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <Stack gap={18}>
          <Lined as="section">
            <Stack gap={14}>
              <SmallTitle as="h2">From your Shopify store</SmallTitle>
              <StoreForm shop={slug} />
            </Stack>
          </Lined>
          <Lined as="section">
            <Stack gap={14}>
              <SmallTitle as="h2">From a file</SmallTitle>
              <P size={15}>
                Shopify, Square, Squarespace, Wix, WooCommerce, or a spreadsheet. We show where the export
                button is.
              </P>
              <Row gap={14} wrap>
                <ButtonLink look="second" to={paths.shop(slug, "coffees/import/file")}>
                  <Icon name="up" size={18} />
                  Choose a file
                </ButtonLink>
                <a className="link" href="/files-to-fill/eightblocks-coffees.csv" download>
                  Get a blank file
                </a>
              </Row>
            </Stack>
          </Lined>
          <Lined as="section">
            <Row between wrap gap={14}>
              <Stack>
                <SmallTitle as="h2">By hand</SmallTitle>
                <Muted>About 3 minutes a coffee</Muted>
              </Stack>
              <ButtonLink look="second" small to={paths.shop(slug, "coffees/new")}>
                Add a coffee
              </ButtonLink>
            </Row>
          </Lined>
        </Stack>
      </Split>
    </ShopPage>
  );
}
