import { getPoints, type PointsPage } from "@eightblocks/contracts";
import {
  Facts,
  Line,
  Lines,
  Muted,
  Note,
  P,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { AccountPage } from "../../../src/frames/account";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

export const metadata: Metadata = { title: "Your points", robots: { index: false } };

type Row = PointsPage["rows"][number];

/** What happened, as its own line: the shop first, because that is what people remember. */
function said(r: Row, today: string): readonly [title: string, sub: string] {
  const shops = r.shops.join(", ");
  const day = r.on ? w.monthDay(r.on, today) : "";
  switch (r.what) {
    case "on_the_way":
      return [shops, "On the way, yours when you have the coffee"];
    case "earned":
      return [shops, day];
    case "through_the_shop":
      return [`${shops}, through their own link`, day];
    case "refunded":
      return [`${shops}, refunded`, day];
    case "used":
      return ["Used at checkout", day];
    case "came_back":
      return [`Back again${shops ? `, ${shops}` : ""}`, day];
    case "ended":
      return ["Ran out", day];
    case "from_us":
      return ["From us", day];
    case "brought_a_friend":
      return ["You brought a friend", day];
    case "friend_waits":
      return ["A friend sent you", "On the way, yours when you have your first coffee"];
    case "came_with_a_friend":
      return ["A friend sent you", day];
  }
}
const signed = (n: number) => (
  <Text strong size={16}>
    {n > 0 ? `+${w.points(n)}` : w.points(n)}
  </Text>
);

/** Web 12.1 */
export default async function Page() {
  const p = await askForPage(getPoints, {}, paths.points);
  const { perDollar, forADollar, months } = p.rules;
  const year = months === 12 ? "a year" : `every ${w.count(months, "month")}`;
  return (
    <AccountPage on="Points" here={paths.points} title="Your points" wide>
      <Split
        width={350}
        gap={[32, 48]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">How it works</SmallTitle>
              <Facts
                rows={[
                  ["You spend $1", w.points(perDollar)],
                  [w.points(forADollar), "$1.00 off"],
                  ["Shipping and tax", "No points"],
                  ["A roaster’s own QR code", "No points"],
                  ["They count", "When you have the coffee"],
                  ["Money back", "Points for that bag go back too"],
                ]}
              />
            </Stack>
          </Panel>
        }
      >
        <Stack gap={28}>
          <Panel>
            <Stack gap={6}>
              <span className="num" style={{ fontSize: 36, lineHeight: 1.15, letterSpacing: "-0.02em" }}>
                {p.now > 0 ? `${w.points(p.now)}, ${w.usd(p.worthCents)}` : w.points(p.now)}
              </span>
              <P size={16}>
                {p.now > 0
                  ? `Use them on any coffee at checkout. They keep as long as you buy once ${year}.`
                  : p.now < 0
                    ? "Money went back for coffee that had brought points you have used. The next ones fill it."
                    : p.coming > 0
                      ? "Your first ones are on the way. They are yours when you have the coffee."
                      : `You get ${w.points(perDollar)} for each dollar of coffee. ${w.points(forADollar)} are a dollar off.`}
              </P>
            </Stack>
          </Panel>
          {p.endsOn ? (
            <Note kind="look" live={false} title={`They run out on ${w.monthDay(p.endsOn)}`}>
              Any order before then keeps them.
            </Note>
          ) : null}
          <Stack gap={6} as="section">
            <Title>What happened</Title>
            {p.rows.length === 0 ? (
              <Muted as="p" size={16}>
                Nothing yet.
              </Muted>
            ) : (
              <Lines>
                {p.rows.map((r) => {
                  const [title, sub] = said(r, p.today);
                  return <Line key={r.id} title={title} sub={sub} value={signed(r.points)} />;
                })}
                {p.before ? (
                  <Line
                    title={p.before.orders > 0 ? w.count(p.before.orders, "order") : "Everything before"}
                    sub={`Before ${w.monthDay(p.before.on, p.today)}`}
                    value={signed(p.before.points)}
                  />
                ) : null}
              </Lines>
            )}
          </Stack>
        </Stack>
      </Split>
    </AccountPage>
  );
}
