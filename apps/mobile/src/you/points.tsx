import { getPoints, type PointsPage } from "@eightblocks/contracts";
import { POINTS_WARN_DAYS } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";
import { isOnTheWay, nextDollar, pointsSay, signed } from "./points-words";

/** What somebody has, what is on its way, and what happened (App 8.5). */
export function PointsScreen() {
  const me = useMe();
  const page = useAsk(getPoints, {}, { keep: true, when: Boolean(me) });
  const now = page.data?.now ?? me?.points ?? 0;
  if (me === null) return <NeedsAccount title="Points" />;
  return (
    <Page
      title={w.count(now, "point")}
      sub={
        page.data && page.data.worthCents > 0 ? `${w.usd(page.data.worthCents)} off any coffee` : undefined
      }
      home={paths.you}
      onRefresh={page.refetch}
    >
      <Loaded of={page}>{(p) => <Points points={p} />}</Loaded>
    </Page>
  );
}

function Points({ points: p }: { readonly points: PointsPage }) {
  const waiting = p.rows.filter(isOnTheWay);
  const counted = p.rows.filter((r) => !isOnTheWay(r));
  const lines = (rows: PointsPage["rows"]) =>
    rows.map((r) => <Row key={r.id} {...pointsSay(r, p.today)} end={signed(r.points)} />);
  return (
    <>
      <NextDollar now={p.now} forADollar={p.rules.forADollar} />
      {p.now < 0 ? (
        <T tone="soft">
          Money went back for coffee that had brought points you have used. The next ones fill it.
        </T>
      ) : null}
      {p.endsOn ? (
        <Card gap={4}>
          <T k="h3">{`They run out on ${w.monthDay(p.endsOn)}.`}</T>
          <T tone="soft">Any order before then keeps them.</T>
        </Card>
      ) : null}
      {waiting.length > 0 ? <Rows title="On the way">{lines(waiting)}</Rows> : null}
      {counted.length > 0 || p.before ? (
        <Rows title="Counted">
          {lines(counted)}
          {p.before ? (
            <Row
              title={
                p.before.orders > 0
                  ? `${w.count(p.before.orders, "order")} before ${w.monthDay(p.before.on, p.today)}`
                  : `Everything before ${w.monthDay(p.before.on, p.today)}`
              }
              end={signed(p.before.points)}
            />
          ) : null}
        </Rows>
      ) : null}
      <Rows>
        <Row title="How points work" to={paths.pointsHow} />
      </Rows>
    </>
  );
}

function NextDollar({ now, forADollar }: { readonly now: number; readonly forADollar: number }) {
  const { c } = useLook();
  const { more, at, cents } = nextDollar(now, forADollar);
  return (
    <Card gap={10}>
      <Box row spread="between" gap={12}>
        <T k="row" w={600} flex>{`${more} more for ${w.usd(cents)}`}</T>
        <T k="small" tone="soft">{`${Math.max(now, 0)} of ${at}`}</T>
      </Box>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.fill, overflow: "hidden" }} aria-hidden>
        <View
          style={{
            width: `${Math.min(100, (Math.max(now, 0) / at) * 100)}%`,
            height: 8,
            borderRadius: 4,
            backgroundColor: c.blue,
          }}
        />
      </View>
    </Card>
  );
}

/** The rules of today (App 8.6). */
export function PointsHowScreen() {
  const me = useMe();
  const page = useAsk(getPoints, {}, { keep: true, when: Boolean(me) });
  if (me === null) return <NeedsAccount title="How points work" />;
  return (
    <Page title="How points work" home={paths.points}>
      <Loaded of={page}>
        {({ rules }) => (
          <>
            <Rows>
              <Row title="Every $1 of coffee" end={w.count(rules.perDollar, "point")} />
              <Row title={w.count(rules.forADollar, "point")} end="$1.00 off" />
              <Row title="Shipping and tax" end="No points" />
              <Row title="A roaster’s own link or QR code" end="No points" />
              <Row title="They count" end="When you have the coffee" />
            </Rows>
            <T tone="soft">
              {`If you get money back, the points for that bag go back too. They stay as long as you buy once every ${w.count(rules.months, "month")}. We tell you ${POINTS_WARN_DAYS} days before any would go.`}
            </T>
          </>
        )}
      </Loaded>
    </Page>
  );
}
