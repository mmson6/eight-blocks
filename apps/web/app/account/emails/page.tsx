import { getEmailTopics } from "@eightblocks/contracts";
import { P, SmallTitle, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { EmailTopics } from "../../../src/account/email-topics";
import { AccountPage } from "../../../src/frames/account";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

export const metadata: Metadata = { title: "Emails", robots: { index: false } };

/** Which emails somebody wants, besides those about their orders (Web 4.5). */
export default async function Page() {
  const { topics } = await askForPage(getEmailTopics, {}, paths.emails);
  return (
    <AccountPage on="Emails" here={paths.emails} title="Emails">
      <Stack gap={4}>
        <SmallTitle>Always sent</SmallTitle>
        <P size={16}>Receipts, roast and pickup updates, shipping, and refunds.</P>
      </Stack>
      <Stack gap={6}>
        <SmallTitle>Your choice</SmallTitle>
        <EmailTopics topics={topics} />
      </Stack>
      <Stack gap={4}>
        <SmallTitle>Text messages</SmallTitle>
        <P size={16}>Not available yet. When they are, you choose first.</P>
      </Stack>
    </AccountPage>
  );
}
