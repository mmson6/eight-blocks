import { getSources } from "@eightblocks/contracts";
import { Inline, Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { ShopifyKey } from "../../../../../../src/numbers/shopify-key";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Connect your Shopify store" };

/** The shop makes a key in its own Shopify account, and with it we read its orders (Web 18.13). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "review/sources/shopify");
  only(leads(work));
  const { connected } = await askForPage(
    getSources,
    { params: { shop: slug } },
    paths.shop(slug, "review/sources/shopify"),
  );
  const mine = connected.find((s) => s.source === "shopify");
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/sources"
      title="Connect your Shopify store"
      sub="Your store makes a key, and with it we read your orders every hour. Five minutes, once."
    >
      <Split
        width={320}
        gap={[36, 48]}
        side={
          <Panel>
            <Stack gap={10}>
              <SmallTitle as="h2">What the key can do</SmallTitle>
              <Muted as="p">
                Read your orders: the day, the coffee, how many, and what they brought. It cannot change
                anything in your store.
              </Muted>
              <Muted as="p">
                It is yours. “Disconnect” here, or delete the app in Shopify, and nobody reads any more.
              </Muted>
              <Muted as="p">
                You would rather not? <Inline to={paths.shop(slug, "review/files/new")}>Upload a file</Inline>
                , two minutes on Monday. Or <Inline to={paths.help}>ask us</Inline>, and we go through it with
                you.
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <ShopifyKey
          shop={slug}
          store={mine?.name ?? ""}
          taken={connected.filter((s) => s.source !== "shopify").flatMap((s) => s.places)}
        />
      </Split>
    </ShopPage>
  );
}
