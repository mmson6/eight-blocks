import { ApiError, lookAtGift } from "@eightblocks/contracts";
import { P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { GiftForThem } from "../../../src/gifts/gift-page";
import { ask } from "../../../src/server/api";

export const metadata: Metadata = { title: "Coffee for you", robots: { index: false } };

/** Whoever gets a gift says where it goes (Web 12.12). The link in the newest email opens it, and no account is needed. */
export default async function Page({ params }: { readonly params: Promise<{ token: string }> }) {
  const { token } = await params;
  const gift = await ask(lookAtGift, { params: { token } }).catch((error) => {
    if (error instanceof ApiError && (error.code === "not_found" || error.code === "invalid_request"))
      return null;
    throw error;
  });
  return (
    <SitePage max={620}>
      {gift ? (
        <GiftForThem gift={gift} token={token} />
      ) : (
        <Stack gap={14}>
          <ToolTitle>This link does not work any more</ToolTitle>
          <P>
            There may be a newer email from us, and only the link in the newest one works. If you cannot find
            it, ask whoever sends you the coffee: they can send it again.
          </P>
        </Stack>
      )}
    </SitePage>
  );
}
