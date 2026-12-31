import { ApiError, getRoast } from "@eightblocks/contracts";
import { ButtonLink, P, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { ask } from "../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Roast plan" };

/** The plan opens at the next roast. A shop without a roast day hears what to do. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "roasts");
  only(work.role !== "accountant");
  let on: string | null = null;
  try {
    on = (await ask(getRoast, { params: { shop: slug, on: "next" } })).on;
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "not_found") throw error;
  }
  if (on) redirect(paths.shop(slug, `roasts/${on}`));
  return (
    <ShopPage work={work} on="Roast plan" title="Roast plan">
      <Stack gap={18} className="narrow-tool">
        <P>No roast is planned. Tell us on which days you roast, and customers can order for them.</P>
        <div>
          <ButtonLink to={paths.shop(slug, "days")}>Set your roast days</ButtonLink>
        </div>
      </Stack>
    </ShopPage>
  );
}
