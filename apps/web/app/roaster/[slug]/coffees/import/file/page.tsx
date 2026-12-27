import { Muted, SmallTitle, Split, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";
import { FileForm } from "../../../../../../src/shelf/import-forms";

export const metadata: Metadata = { title: "Bring in a file" };

/** Where each shop system hides its export button (Web 8.23). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "coffees/import/file");
  only(leads(work));
  return (
    <ShopPage work={work} on="Coffees" back="coffees/import" title="Which system do you use?">
      <Split
        width={320}
        gap={[28, 56]}
        side={
          <Stack gap={20}>
            <Stack gap={4}>
              <SmallTitle as="h2">What comes in</SmallTitle>
              <Muted as="p">Name, sizes, prices, description, photos if the file has them.</Muted>
            </Stack>
            <Stack gap={4}>
              <SmallTitle as="h2">What we leave out</SmallTitle>
              <Muted as="p">
                Mugs, gear, gift cards, and things without a price. You see the list before anything comes in.
              </Muted>
            </Stack>
            <div>
              <a className="link" href="/files-to-fill/eightblocks-coffees.csv" download>
                Get a blank file
              </a>
            </div>
          </Stack>
        }
      >
        <FileForm shop={slug} />
      </Split>
    </ShopPage>
  );
}
