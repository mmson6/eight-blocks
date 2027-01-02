import { ApiError, getInvite, howItWorks, tasteMatches } from "@eightblocks/contracts";
import { INVITE_KEPT_DAYS } from "@eightblocks/core/live";
import { ButtonLink, Muted, P, PageTitle, Section, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SitePage } from "../../../src/frames/site";
import { RememberInvite } from "../../../src/friends/remember-invite";
import { paths } from "../../../src/paths";
import { ask } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { Cards } from "../../../src/shop/cards";

interface Props {
  readonly params: Promise<{ word: string }>;
}
const inviteOf = cache(async (word: string) => {
  try {
    return await ask(getInvite, { params: { word } });
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [i, { market }] = await Promise.all([inviteOf((await params).word), visitor()]);
  return i
    ? {
        title: `${i.from || "A friend"} brings you to Eight Blocks`,
        description: `Fresh coffee from roasters near you. Your first bag comes with ${i.points} points, that is ${w.usd(i.worthCents)}.`,
        openGraph: { images: [paths.picture("city", [market.slug])] },
        robots: { index: false },
      }
    : { robots: { index: false } };
}

/** The link of a friend (App 1.4, Web 12.10): what both get, and three coffees to begin with. */
export default async function Page({ params }: Props) {
  const { word } = await params;
  const [i, { market }] = await Promise.all([inviteOf(word), visitor()]);
  if (!i) notFound();
  const from = i.from || "A friend";
  if (i.you !== "new") {
    return (
      <SitePage>
        <Stack gap={18}>
          <PageTitle>{i.you === "sender" ? "This is your own link." : "You know us already."}</PageTitle>
          <P size={[17, 19]} style={{ maxWidth: 620 }}>
            {i.you === "sender"
              ? `Send it to a friend. When they have their first coffee, both of you get ${i.points} points.`
              : `The link of ${from} is for people who have never ordered here. Your own one brings you ${i.points} points for each friend.`}
          </P>
          <div>
            <ButtonLink to={paths.invite}>{i.you === "sender" ? "Send it" : "Get my link"}</ButtonLink>
          </div>
        </Stack>
      </SitePage>
    );
  }
  const [how, three] = await Promise.all([
    ask(howItWorks, { query: { market: market.slug } }),
    ask(tasteMatches, { query: { market: market.slug } }),
  ]);
  return (
    <SitePage>
      <RememberInvite word={word} />
      <Stack gap={[40, 72]}>
        <Stack gap={[14, 18]}>
          <Muted size={[16, 18]}>From {from}</Muted>
          <PageTitle style={{ maxWidth: 900 }}>Your first bag comes with {i.points} points.</PageTitle>
          <P size={[17, 19]} style={{ maxWidth: 620 }}>
            That is {w.usd(i.worthCents)}, once you have your first order.
            {how.firstOrderCents
              ? ` It adds to the ${w.usd(how.firstOrderCents)} off at every new roaster.`
              : ""}{" "}
            {from} gets the same.
          </P>
          <div style={{ paddingTop: 6 }}>
            <ButtonLink to={paths.coffees(market.slug)}>See coffee near you</ButtonLink>
          </div>
          <Muted size={14}>
            For your first order here, within {INVITE_KEPT_DAYS} days. The points need an account, and an
            email is enough for one.
          </Muted>
        </Stack>
        {three.coffees.length > 0 ? (
          <Section title="Three to begin with">
            <Cards coffees={three.coffees} market={market.slug} today={three.market.today} cols={3} />
          </Section>
        ) : null}
      </Stack>
    </SitePage>
  );
}
