import { getListingActivity } from "@eightblocks/contracts";
import { ButtonLink, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { ActivityTable, type Days, DaysChips } from "../../../src/ours/listings/activity";
import { paths } from "../../../src/paths";
import { type Words, word } from "../../../src/server/order";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Listing activity" };

/** Web 10.11 */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const wish = await word(searchParams, "days");
  const days: Days = wish === "90" || wish === "all" ? wish : "30";
  const here = paths.admin("activity", { days: wish });
  const page = await askOurs(getListingActivity, { query: { days } }, here);
  return (
    <OursPage
      on="Listing activity"
      title="Listing activity"
      sub="Start with the roasters people already ask for"
      actions={
        <ButtonLink look="second" small to={paths.admin("activity/csv", { days: wish })} outside>
          CSV
        </ButtonLink>
      }
    >
      <Stack gap={20}>
        <DaysChips on={days} />
        <ActivityTable page={page} />
      </Stack>
    </OursPage>
  );
}
