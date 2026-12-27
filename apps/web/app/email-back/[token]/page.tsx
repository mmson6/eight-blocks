import { lookAtEmailChange } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { EmailBack } from "../../../src/account/email-back";
import { BarePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

export const metadata: Metadata = {
  title: "Change your email back",
  robots: { index: false },
  referrer: "no-referrer",
};

/** The button in the email to the old address (Web 5.44). */
export default async function Page({ params }: { readonly params: Promise<{ token: string }> }) {
  const token = decodeURIComponent((await params).token);
  const change = await askForPage(lookAtEmailChange, { params: { token } }, paths.home);
  return (
    <BarePage max={520}>
      <EmailBack token={token} {...change} />
    </BarePage>
  );
}
