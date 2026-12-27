import { Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SignOut } from "../../../src/account/sign-out";
import { OurLines, OursPage } from "../../../src/frames/ours";
import { ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Admin menu" };

/** On a phone (Web 10.19). A computer shows it beside every page. */
export default async function Page() {
  return (
    <OursPage on="Overview" title="Menu">
      <Stack gap={28} className="our-menu">
        <OurLines menu={await ourMenu()} />
        <SignOut />
      </Stack>
    </OursPage>
  );
}
