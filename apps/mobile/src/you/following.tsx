import { listFollowing } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";

/** The roasters somebody hears from (App 8.7). The bell opens what reaches them. */
export function FollowingScreen() {
  const me = useMe();
  const page = useAsk(listFollowing, {}, { keep: true, when: Boolean(me) });
  if (me === null) return <NeedsAccount title="Following" />;
  return (
    <Page
      title="Following"
      sub="Buying from a roaster follows it for you"
      home={paths.you}
      onRefresh={page.refetch}
    >
      <Loaded of={page}>
        {({ shops, market }) =>
          shops.length === 0 ? (
            <Card p={20} gap={14}>
              <T k="coffee">Nobody yet.</T>
              <T k="body" tone="soft">
                Follow a roaster, and we tell you the morning before each roast.
              </T>
              <Button to={paths.roasters}>See the roasters</Button>
            </Card>
          ) : (
            <>
              <Rows inset={byPicture}>
                {shops.map((s) => (
                  <Row
                    key={s.slug}
                    strong
                    picture={s.look ? <Thumb look={s.look} /> : undefined}
                    title={s.name}
                    sub={nextSays(s, market.today)}
                    to={paths.roaster(s.slug)}
                    control={
                      <Round
                        icon={s.about.roastDays || s.about.newCoffee ? "bell" : "bellOff"}
                        label={`What to hear about ${s.name}`}
                        to={paths.hear(s.slug)}
                        ground="fill"
                      />
                    }
                  />
                ))}
              </Rows>
              <Button kind="soft" to={paths.roasters}>
                Find more roasters
              </Button>
            </>
          )
        }
      </Loaded>
    </Page>
  );
}
const byPicture = 80;

export const nextSays = (
  s: {
    readonly nextRoast: { readonly on: string } | null;
    readonly away: { readonly until: string | null } | null;
  },
  today: string,
): string =>
  s.away
    ? s.away.until
      ? `Back ${w.when(s.away.until, today)}`
      : "Takes a break"
    : s.nextRoast
      ? `Roasts ${w.when(s.nextRoast.on, today)}`
      : "No roast planned yet";
