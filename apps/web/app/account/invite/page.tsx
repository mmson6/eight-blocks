import { getMyInvite } from "@eightblocks/contracts";
import { Line, Lines, Muted, Panel, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { AccountPage } from "../../../src/frames/account";
import { ShareLink } from "../../../src/friends/share-link";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

export const metadata: Metadata = { title: "Bring a friend", robots: { index: false } };

/** Web 12.10 */
export default async function Page() {
  const { invite: i } = await askForPage(getMyInvite, {}, paths.invite);
  if (!i) {
    return (
      <AccountPage
        on="Bring a friend"
        here={paths.invite}
        title="Bring a friend"
        sub="Nobody can invite right now. The points you have stay as they are."
      >
        {null}
      </AccountPage>
    );
  }
  return (
    <AccountPage
      on="Bring a friend"
      here={paths.invite}
      title={`Bring a friend, both get ${w.points(i.points)}`}
      sub={`That is ${w.usd(i.worthCents)} each. Yours arrives when they pick up or receive their first order.`}
    >
      <Stack gap={24}>
        <Panel>
          <Stack gap={12}>
            <Muted size={14}>Your link</Muted>
            <Text strong size={[18, 20]} className="break">
              {i.url.replace(/^https?:\/\//, "")}
            </Text>
            <ShareLink
              url={i.url}
              text={`Fresh coffee from roasters near you. Your first bag comes with ${i.points} points.`}
            />
          </Stack>
        </Panel>
        <Lines label="What came of it">
          <Line
            title="Joined"
            {...(i.waiting > 0
              ? {
                  sub: `${i.waiting === 1 ? "One of them waits" : `${i.waiting} of them wait`} for their coffee`,
                }
              : {})}
            value={w.count(i.joined, "friend")}
          />
          <Line
            title="Points from invites"
            value={i.got > 0 ? `${w.points(i.got)}, ${w.usd(i.gotCents)}` : w.points(0)}
          />
        </Lines>
        <Muted as="p" size={14}>
          For people who have never ordered here. They see your first name, and we never tell you who came.
        </Muted>
      </Stack>
    </AccountPage>
  );
}
