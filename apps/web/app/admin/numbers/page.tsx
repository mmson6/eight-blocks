import { getHowItGoes } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { CityChips, OrdersByWeek, OurShares } from "../../../src/ours/how-it-goes";
import { paths } from "../../../src/paths";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "How it goes" };
type Words = Promise<Readonly<Record<string, string | string[] | undefined>>>;

/** Whether Eight Blocks works (Web 10.29). Once a week, on Monday. */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const { city } = await searchParams;
  const wish = typeof city === "string" ? city : undefined;
  const page = await askOurs(getHowItGoes, { query: { city: wish } }, paths.admin("numbers", { city: wish }));
  return (
    <OursPage
      on="How it goes"
      title="How it goes"
      sub="Look once a week. One number alone says little, the same number three weeks in a row says a lot"
    >
      <Stack gap={[28, 36]}>
        <CityChips cities={page.cities} on={wish ?? null} />
        <OrdersByWeek page={page} />
        <OurShares page={page} />
      </Stack>
    </OursPage>
  );
}
