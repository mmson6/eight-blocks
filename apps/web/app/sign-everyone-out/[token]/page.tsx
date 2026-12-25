import type { Metadata } from "next";
import { EveryoneOut } from "../../../src/account/everyone-out";
import { BarePage } from "../../../src/frames/site";

export const metadata: Metadata = {
  title: "Sign everyone out",
  robots: { index: false },
  referrer: "no-referrer",
};

export default async function Page({ params }: { readonly params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <BarePage max={520}>
      <EveryoneOut token={decodeURIComponent(token)} />
    </BarePage>
  );
}
