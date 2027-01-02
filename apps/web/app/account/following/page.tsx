import { type AnswerOf, listFollowing } from "@eightblocks/contracts";
import { TELL_BEFORE_EACH } from "@eightblocks/core/live";
import { ButtonLink, Line, Lines, P, TextLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { AccountPage } from "../../../src/frames/account";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { FollowButton } from "../../../src/shop/follow-button";

export const metadata: Metadata = { title: "Following", robots: { index: false } };

type Shop = AnswerOf<typeof listFollowing>["shops"][number];

/** "Roasts tomorrow, order by 6:00 pm today" */
function nextOf(s: Shop, today: string): string {
  if (s.nextRoast) {
    const { on, orderBy, timeZone } = s.nextRoast;
    return `Roasts ${w.when(on, today)}, order by ${w.deadline(orderBy, timeZone, today)}`;
  }
  if (s.away) return s.away.until ? `Back on ${w.day(s.away.until, today)}` : "Takes a break";
  return "No roast is planned";
}

/** The roasters somebody follows, by their next roast (Web 4.6). */
export default async function Page() {
  const { market, shops } = await askForPage(listFollowing, {}, paths.following);
  return (
    <AccountPage
      on="Following"
      here={paths.following}
      title="Following"
      sub={`We email you on the morning of the last day to order, at most ${w.times(TELL_BEFORE_EACH)} a week for one roaster. Buying from a roaster follows it for you.`}
    >
      {shops.length > 0 ? (
        <Lines label="Roasters you follow" className="rows--lined">
          {shops.map((s) => (
            <Line
              key={s.slug}
              title={s.name}
              to={paths.roaster(s.market, s.slug)}
              sub={
                <>
                  {nextOf(s, market.today)}
                  <br />
                  {s.orders > 0 ? w.count(s.orders, "order") : "Nothing ordered yet"}
                </>
              }
            >
              <FollowButton shop={s.slug} name={s.name} following here={paths.following} small />
            </Line>
          ))}
        </Lines>
      ) : (
        <P size={16}>You follow nobody yet. Press “Follow” on the page of a roaster.</P>
      )}
      <div>
        {shops.length > 0 ? (
          <TextLink to={paths.roasters(market.slug)}>Find more roasters</TextLink>
        ) : (
          <ButtonLink to={paths.roasters(market.slug)}>Find a roaster</ButtonLink>
        )}
      </div>
    </AccountPage>
  );
}
