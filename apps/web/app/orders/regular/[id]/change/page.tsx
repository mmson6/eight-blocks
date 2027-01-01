import { getRegularChoices, getRegularOrder, listAddresses } from "@eightblocks/contracts";
import { Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SitePage } from "../../../../../src/frames/site";
import { paths } from "../../../../../src/paths";
import { ChangeRegular } from "../../../../../src/regular/change-form";
import { ask, askForPage } from "../../../../../src/server/api";

export const metadata: Metadata = { title: "Change your regular order", robots: { index: false } };

/** Another coffee, size, grind, rhythm or way (Web 12.7). It stays with the same roaster. */
export default async function Page({ params }: { readonly params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await askForPage(getRegularOrder, { params: { id } }, paths.regular(id, "change"));
  if (order.state.is === "stopped") redirect(paths.regular(id));
  const [choices, { addresses }] = await Promise.all([
    ask(getRegularChoices, { params: { id } }),
    ask(listAddresses, {}),
  ]);
  return (
    <SitePage on="Orders" back={paths.regular(id)} max={620}>
      <Stack gap={[24, 32]}>
        <ToolTitle>Change it</ToolTitle>
        <ChangeRegular order={order} choices={choices} addresses={addresses} />
      </Stack>
    </SitePage>
  );
}
