import { ApiError, lookAtInvite } from "@eightblocks/contracts";
import { P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { BarePage } from "../../../src/frames/site";
import { ask } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { Join } from "../../../src/team/join";

export const metadata: Metadata = { title: "Join a team", robots: { index: false }, referrer: "no-referrer" };

/** Behind the button of an invite, and of a hand-over (Web 6.15). */
export default async function Page({ params }: { readonly params: Promise<{ link: string }> }) {
  const link = decodeURIComponent((await params).link);
  const { me } = await visitor();
  const invite = await ask(lookAtInvite, { params: { link } }).catch((error: unknown) => {
    // Sent once more: the older email has a link that stopped.
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  });
  return (
    <BarePage>
      {invite ? (
        <Join link={link} invite={invite} me={me && { name: me.name ?? "", email: me.email }} />
      ) : (
        <Stack gap={10}>
          <ToolTitle>This link does not work any more</ToolTitle>
          <P size={17}>There may be a newer email from us in your inbox. If not, ask for a new invite.</P>
        </Stack>
      )}
    </BarePage>
  );
}
