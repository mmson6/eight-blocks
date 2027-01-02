import { Facts, Inline, P, SmallTitle, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { openCity } from "../../../src/server/visitor";
import { TellMe } from "../../../src/shop/tell-me";

export const metadata: Metadata = { title: "Roasting at home" };

/** Web 6.24 */
export default async function Page() {
  const { me, market } = await openCity();
  return (
    <SitePage max={620}>
      <Stack gap={[24, 36]}>
        <Stack gap={8}>
          <ToolTitle>Not yet, sorry</ToolTitle>
          <P size={17}>
            For now we work only with roasters in a licensed commercial space. The rules for home kitchens are
            different, and we want to get them right first.
          </P>
        </Stack>
        <Stack gap={12}>
          <SmallTitle as="h2">Closer than you think</SmallTitle>
          <Facts
            sentences
            rows={[
              ["A shared kitchen", "Hours in a licensed kitchen or roastery count"],
              ["A friend’s roaster", "If they are licensed and you may use it, that counts too"],
              [
                "Not sure?",
                <Inline key="ask" to={paths.help}>
                  Ask us
                </Inline>,
              ],
            ]}
          />
        </Stack>
        <Stack gap={14}>
          <SmallTitle as="h2">Hear from us when home roasters can join</SmallTitle>
          <TellMe
            wish={{ about: "home_roaster" }}
            button="Tell me"
            email={me?.email ?? null}
            to={paths.told(market.slug)}
          />
        </Stack>
      </Stack>
    </SitePage>
  );
}
