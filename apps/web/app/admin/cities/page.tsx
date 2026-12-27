import { getCities } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { AddCity, CityRulesPart, CityTable } from "../../../src/ours/rules/cities";
import { MailHolidays } from "../../../src/ours/rules/holidays";
import { TaxTowns } from "../../../src/ours/rules/towns";
import { paths } from "../../../src/paths";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Cities" };

interface Asked {
  readonly searchParams: Promise<{ readonly city?: string }>;
}

/** Web 10.16 */
export default async function Page({ searchParams }: Asked) {
  const { city } = await searchParams;
  const [page, { can }] = await Promise.all([askOurs(getCities, {}, paths.admin("cities")), ourMenu()]);
  const mayAll = can === "everything";
  const shown = page.cities.find((c) => c.slug === city) ?? page.cities[0];
  return (
    <OursPage on="Cities" title="Cities" {...(mayAll ? { actions: <AddCity /> } : {})}>
      <Stack gap={[30, 40]}>
        <CityTable page={page} mayAll={mayAll} />
        {shown ? <CityRulesPart key={shown.slug} city={shown} cities={page.cities} mayAll={mayAll} /> : null}
        <TaxTowns page={page} />
        <MailHolidays today={page.today} holidays={page.holidays} />
      </Stack>
    </OursPage>
  );
}
