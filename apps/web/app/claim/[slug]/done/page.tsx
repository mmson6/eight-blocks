import { ButtonLink, Grid, Muted, P, Panel, SmallTitle, Stack, Title, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { type ClaimParams, claimOf } from "../../../../src/server/claim";

export const metadata: Metadata = { title: "The page is yours", robots: { index: false } };

/** What to do first (Web 6.18). */
export default async function Page({ params }: ClaimParams) {
  const { slug } = await params;
  const c = await claimOf(slug);
  if (!c.shop) redirect(paths.claim(slug));
  const { listing, mine, timeZone } = c;
  const { shop } = c;
  const today = w.dayAt(c.now, timeZone);
  const held = mine?.proofHeldAt;
  const team = mine?.says === "works_there";
  return (
    <SitePage max={860}>
      <Stack gap={[32, 52]}>
        <Stack gap={8}>
          {held ? (
            <Muted>
              Confirmed {w.when(w.dayAt(held, timeZone), today)}, {w.time(held, timeZone)}
            </Muted>
          ) : null}
          <ToolTitle>
            {team ? `You are on the team of ${listing.name}` : `${listing.name} is yours`}
          </ToolTitle>
          <P size={17}>
            {team
              ? "You see what the owner lets you see."
              : "What would you like to do first? You can do the other one any day."}
          </P>
        </Stack>
        {team ? (
          <div>
            <ButtonLink to={paths.shop(shop)}>Open {listing.name}</ButtonLink>
          </div>
        ) : (
          <>
            <Grid cols={[1, 2]} gap={[16, 24]}>
              <Panel>
                <Stack gap={14}>
                  <Title>Fix my page</Title>
                  <P>
                    Hours, photos, your story, a price range. People find you and walk in. Free, and it stays
                    free.
                  </P>
                  <Muted>5 minutes</Muted>
                  <ButtonLink look="second" full to={paths.shop(shop)}>
                    Fix my page
                  </ButtonLink>
                </Stack>
              </Panel>
              <Panel>
                <Stack gap={14}>
                  <Title>Take orders too</Title>
                  <P>
                    Your coffee can be ordered here for pickup or by mail. Free to set up, you pay only when
                    we bring somebody.
                  </P>
                  <Muted>15 minutes. We check your license</Muted>
                  <ButtonLink full to={paths.shop(shop, "open")}>
                    Start
                  </ButtonLink>
                </Stack>
              </Panel>
            </Grid>
            <Stack gap={12}>
              <SmallTitle as="h2">So nobody can take it from you</SmallTitle>
              <P>
                For the first {w.numberWord(c.protectedDays)} days we look at every change of name, address,
                and phone before it shows. Hours and photos change at once. If anybody else ever asks for this
                page, you hear about it first and have {w.numberWord(c.ownerDays)} days to answer.
              </P>
            </Stack>
          </>
        )}
      </Stack>
    </SitePage>
  );
}
