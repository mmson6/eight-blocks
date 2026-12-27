import { P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { NotMe } from "../../../../src/checkout/not-me";
import { BarePage } from "../../../../src/frames/site";

export const metadata: Metadata = {
  title: "Not your order?",
  robots: { index: false },
  referrer: "no-referrer",
};

/** Somebody typed an address that is not theirs. */
export default async function NotMePage({ params }: { readonly params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <BarePage>
      <Stack gap={10}>
        <ToolTitle>Not your order?</ToolTitle>
        <P size={17}>
          Somebody typed your address by mistake. We take it off this order, and you get no more emails about
          it.
        </P>
      </Stack>
      <NotMe token={token} />
    </BarePage>
  );
}
