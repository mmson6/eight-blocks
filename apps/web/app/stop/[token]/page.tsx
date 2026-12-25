import type { Metadata } from "next";
import { Stopped } from "../../../src/account/stopped";
import { BarePage } from "../../../src/frames/site";

export const metadata: Metadata = {
  title: "Emails stopped",
  robots: { index: false },
  referrer: "no-referrer",
};

/** The link under every email that can be stopped. No sign-in, and it never runs out (Web 4.12). */
export default async function StopPage({ params }: { readonly params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <BarePage max={520}>
      <Stopped token={decodeURIComponent(token)} />
    </BarePage>
  );
}
