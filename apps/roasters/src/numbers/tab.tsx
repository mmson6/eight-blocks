import { type AnswerOf, getCash, getWeek, getWeekSoFar } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box, share } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { Redirect } from "expo-router";
import { View } from "react-native";
import { PhoneSigns, ShopPill } from "../kit/bars";
import { InTab } from "../kit/in-tab";
import { Pane } from "../kit/pane";
import { Badge, Dot, Num, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { BehindTheLock } from "../settings/numbers-lock";
import { serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { Bars, NumberCard, PLACE_COLORS, whole } from "./parts";
import { weeksOf } from "./spans";

type SoFar = AnswerOf<typeof getWeekSoFar>;

/** The fifth tab: what came in since Monday, and what is left of it (roasters 6). Staff never sees it. */
export function NumbersTab() {
  const isPhone = useShape() === "phone";
  const { seesMoney } = useShop();
  // The ten minutes of "It is me" are over, or somebody works as staff from now on.
  if (!seesMoney) return <Redirect href={paths.today} />;
  const first = <BehindTheLock isTab>{isPhone ? <OnPhone /> : <OnTablet />}</BehindTheLock>;
  return isPhone ? first : <InTab tab="numbers" first={first} />;
}

function useSoFar() {
  const { shop } = useShop();
  return useAsk(getWeekSoFar, { params: { shop } }, { keep: true, fresh: 60 });
}

function OnPhone() {
  const of = useSoFar();
  return (
    <Page
      isTab
      leave="none"
      left={<ShopPill />}
      right={<PhoneSigns />}
      title="Numbers"
      gap={12}
      onRefresh={() => of.refetch()}
    >
      <Loaded of={of} needs="Your numbers">
        {(n) =>
          n.isStarted ? (
            <>
              <Sold n={n} />
              <Places n={n} />
              <LastWeek n={n} />
              <More n={n} />
            </>
          ) : (
            <NotStarted n={n} />
          )
        }
      </Loaded>
    </Page>
  );
}

function OnTablet() {
  const of = useSoFar();
  const isWide = useShape() === "wide";
  const { leads } = useShop();
  // Before the first numbers the question is the title.
  const asks = of.data ? !of.data.isStarted : false;
  return (
    <Pane {...(asks ? {} : { title: "Numbers" })} gap={14} wide onRefresh={() => of.refetch()}>
      <Loaded of={of} needs="Your numbers">
        {(n) =>
          !n.isStarted ? (
            <NotStarted n={n} />
          ) : isWide ? (
            <Box row at="start" gap={16}>
              <Box gap={14} style={{ flex: 1.5 }}>
                <Sold n={n} />
                <Box row at="stretch" gap={14}>
                  <LastWeek n={n} />
                  <Ahead n={n} />
                </Box>
              </Box>
              <Box flex gap={12}>
                <Places n={n} />
                <Rows inset={62}>
                  <PayoutRow n={n} />
                  <CostsRow n={n} />
                  <BagsRow n={n} />
                </Rows>
                {leads ? (
                  <Button kind="soft" large icon="camera" to={paths.receipt()}>
                    Photo of a receipt
                  </Button>
                ) : null}
              </Box>
            </Box>
          ) : (
            <>
              <Sold n={n} />
              <Places n={n} />
              <Box row at="stretch" gap={14}>
                <LastWeek n={n} />
                <Ahead n={n} />
              </Box>
              <More n={n} isShort />
            </>
          )
        }
      </Loaded>
    </Pane>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const weekdayOf = (day: string): number => new Date(`${day}T12:00:00Z`).getUTCDay();

/** What came in since Monday, and whether that is more than a week ago at the same time. */
function Sold({ n }: { readonly n: SoFar }) {
  const { c } = useLook();
  const { work, leads } = useShop();
  const shape = useShape();
  const isPhone = shape === "phone";
  const scale = useScale();
  const now = new Date(serverNow());
  const day = w.weekdayLong(weekdayOf(n.today));
  const { timeZone, today } = work;
  const trouble =
    n.trouble && w.sourceTrouble(n.trouble.source, n.trouble.why, { at: n.trouble.since, timeZone, today });
  const says =
    n.more === null
      ? null
      : n.more === 0
        ? `As much as last ${day} at this time`
        : `${n.more > 0 ? "More" : "Less"} than last ${day} at this time`;
  const words = (
    <Box gap={4} style={isPhone ? {} : share()}>
      <Box row wrap spread="between" gap={10} style={{ rowGap: 0 }}>
        <T k="small" tone="soft">
          Sold since Monday
        </T>
        {isPhone ? (
          <T k="small" tone="soft">
            {`${DAYS[weekdayOf(n.today)]}, ${w.time(now, work.timeZone)}`}
          </T>
        ) : null}
      </Box>
      <Box row wrap at="center" gap={12}>
        <Num size={isPhone ? 56 : 92 * scale}>{whole(n.cents)}</Num>
        {n.more ? (
          <Badge isBeside shade={n.more > 0 ? "green" : "amber"}>
            {`${n.more > 0 ? "+" : "−"}${whole(Math.abs(n.more))}`}
          </Badge>
        ) : null}
      </Box>
      {says ? (
        <T k="small" tone="soft">
          {says}
        </T>
      ) : null}
    </Box>
  );
  const bars = (
    <Bars
      height={isPhone ? 84 : 130 * scale}
      says={`Day by day: ${w.list(n.days.filter((d) => d.cents !== null).map((d) => `${w.weekdayLong(weekdayOf(d.on))} ${whole(d.cents ?? 0)}`))}`}
      bars={n.days.map((d) => ({
        key: d.on,
        value: d.cents ?? 0,
        isNow: d.on === n.today,
        name: isPhone ? (DAYS[weekdayOf(d.on)]?.[0] ?? "") : (DAYS[weekdayOf(d.on)] ?? ""),
      }))}
    />
  );
  return (
    <Card p={isPhone ? 18 : 24}>
      {isPhone ? (
        <Box gap={14}>
          {words}
          {bars}
        </Box>
      ) : (
        <Box row at="end" gap={28}>
          {words}
          <View style={{ flex: 1 }}>{bars}</View>
        </Box>
      )}
      {trouble ? (
        <Box gap={4} pt={12} at="start">
          <T k="small" w={600} color={c.danger}>
            {`${trouble.title}.`}
          </T>
          <T k="small" tone="soft" style={{ paddingBottom: 6 }}>
            {trouble.text}
          </T>
          {leads && n.trouble?.why !== "silent" ? (
            <Button kind="soft" small narrow to={paths.web("/review/sources")}>
              Connect it once more
            </Button>
          ) : null}
        </Box>
      ) : null}
    </Card>
  );
}

function Places({ n }: { readonly n: SoFar }) {
  const { work } = useShop();
  const note = n.asOf
    ? `Counter and website as of ${w.timeOrDay(n.asOf, work.timeZone, work.today)}`
    : undefined;
  return (
    <Rows note={note}>
      {n.places.map((p) => (
        <Row
          key={p.place}
          title={w.placeName(p.place)}
          {...(p.cents === null ? { sub: "It comes with the numbers of Monday" } : { end: whole(p.cents) })}
          picture={<Dot color={PLACE_COLORS[p.place]} size={12} />}
          to={paths.sales}
        />
      ))}
      {n.drinks ? (
        <Row title="Drinks and food" end={whole(n.drinks)} picture={<Dot color="#A9A69F" size={12} />} />
      ) : null}
    </Rows>
  );
}

function LastWeek({ n }: { readonly n: SoFar }) {
  const { shop, leads } = useShop();
  const { data } = useAsk(getWeek, { params: { shop }, query: {} }, { keep: true, fresh: 300 });
  const isPhone = useShape() === "phone";
  const bars = data?.page?.bars.slice(-12) ?? [];
  const kept = n.lastWeek?.kept ?? null;
  if (!n.lastWeek) return null;
  if (kept === null)
    return (
      <NumberCard
        title="Last week"
        n="?"
        sub="One number is missing"
        to={leads ? paths.missing() : paths.week()}
      />
    );
  return (
    <NumberCard
      title={kept < 0 ? "Last week cost you" : "Last week you kept"}
      n={whole(Math.abs(kept))}
      sub={isPhone ? undefined : "The Monday review"}
      to={paths.week()}
    >
      {bars.length > 2 ? (
        <Bars
          height={isPhone ? 36 : 76}
          gap={4}
          says={`The last ${bars.length} weeks`}
          bars={bars.map((b, i) => ({ key: b.from, value: b.kept, isNow: i === bars.length - 1 }))}
        />
      ) : null}
    </NumberCard>
  );
}

/** The day on which least is in the bank. */
function Ahead({ n }: { readonly n: SoFar }) {
  const { shop, leads } = useShop();
  const { data } = useAsk(getCash, { params: { shop } }, { keep: true, fresh: 300, when: n.lowest !== null });
  if (!n.lowest)
    return (
      <NumberCard
        title="Plan ahead"
        n="?"
        sub={
          leads
            ? "Say what is in the bank, and we look ten weeks ahead"
            : "Nobody has said what is in the bank"
        }
        to={paths.ahead}
      />
    );
  const weeks = data?.ready ? weeksOf(data.now.days) : [];
  return (
    <NumberCard
      title="Plan ahead"
      n={whole(n.lowest.cents)}
      sub={`Lowest on ${w.monthDay(n.lowest.on)}.${data ? ` Your limit is ${whole(data.floor)}` : ""}`}
      to={paths.ahead}
    >
      {data?.ready ? (
        <Bars
          height={76}
          gap={4}
          says={`The lowest day of each week ahead. The lowest of all is ${w.dateName(n.lowest.on)}`}
          floor={data.floor}
          bars={weeks.map((x) => ({ key: x.on, value: x.balance, isBad: x.on === data.now.lowest.on }))}
        />
      ) : null}
    </NumberCard>
  );
}
function PayoutRow({ n }: { readonly n: SoFar }) {
  const { work } = useShop();
  return (
    <Row
      title="Payouts"
      sub={
        n.payout
          ? `${w.usd(n.payout.cents)} ${n.payout.on <= work.today ? "today" : w.onDay(n.payout.on, work.today)}`
          : "What we sent to your bank"
      }
      picture={<Tile icon="dollar" />}
      to={paths.payouts}
    />
  );
}
function CostsRow({ n }: { readonly n: SoFar }) {
  return (
    <Row
      title={n.costs ? `Costs in ${w.monthName(`${n.costs.month}-01`)}` : "Costs"}
      sub={
        n.papers > 0
          ? `${w.sentence(w.count(n.papers, "paper"))} ${n.papers === 1 ? "waits" : "wait"} for your yes`
          : n.costs
            ? `${whole(n.costs.cents)} so far`
            : "What the shop pays"
      }
      picture={<Tile icon="receipt" {...(n.papers > 0 ? { shade: "amber" as const } : {})} />}
      to={paths.costs()}
    />
  );
}
function BagsRow({ n }: { readonly n: SoFar }) {
  return (
    <Row
      title="What each bag leaves"
      sub={n.bags ? `From ${w.usd(n.bags.from)} to ${w.usd(n.bags.until)}` : "After beans, bag and fees"}
      picture={<Tile icon="bag" />}
      to={paths.bags}
    />
  );
}
function More({ n, isShort = false }: { readonly n: SoFar; readonly isShort?: boolean }) {
  const { leads } = useShop();
  return (
    <Rows inset={62}>
      {leads ? (
        <Row title="Photo of a receipt" picture={<Tile icon="camera" />} to={paths.receipt()} />
      ) : null}
      <PayoutRow n={n} />
      {isShort ? null : (
        <Row
          title="Plan ahead"
          sub={
            n.lowest
              ? `Lowest on ${w.monthDay(n.lowest.on)}: ${whole(n.lowest.cents)}`
              : "Will the money be enough?"
          }
          picture={<Tile icon="chart" />}
          to={paths.ahead}
        />
      )}
      <CostsRow n={n} />
      <BagsRow n={n} />
    </Rows>
  );
}

/** They have told us nothing of their own yet. What they sold here stands there already. */
function NotStarted({ n }: { readonly n: SoFar }) {
  const isPhone = useShape() === "phone";
  const isShops = useTablet() !== null;
  const { leads } = useShop();
  const size = 64 * useScale();
  const here = n.places.find((p) => p.place === "eightblocks")?.cents ?? 0;
  const known = (
    <Rows title="What we know already" inset={62}>
      <Row
        title="Eight Blocks since Monday"
        end={whole(here)}
        picture={<Dot color={PLACE_COLORS.eightblocks} size={12} />}
      />
      <PayoutRow n={n} />
      {leads ? (
        <Row
          title="Photo of a receipt"
          sub="You can begin with one"
          picture={<Tile icon="camera" />}
          to={paths.receipt()}
        />
      ) : null}
    </Rows>
  );
  const ask = (
    <Box gap={16} style={isPhone ? {} : { ...share(1.4), minHeight: 480 }}>
      <T
        k={isPhone ? "h1" : "first"}
        accessibilityRole="header"
        {...(isPhone
          ? {}
          : { style: { fontSize: size, lineHeight: size * 1.06, letterSpacing: -size * 0.035 } })}
      >
        {"What did you\nkeep last week?"}
      </T>
      <T
        k={isPhone ? "body" : "h3"}
        {...(isPhone ? {} : { w: 400 as const, style: { maxWidth: 460 } })}
        tone="soft"
      >
        Three rough numbers are enough: what your beans cost, what the shop costs, and what you sold. Five
        minutes.
      </T>
      {isPhone ? null : <View style={{ flexGrow: 1 }} />}
      {leads && !isShops ? (
        <Box style={isPhone ? {} : { alignSelf: "flex-start", minWidth: 200 }}>
          <Button large to={paths.web("/review/start")}>
            Begin
          </Button>
        </Box>
      ) : null}
    </Box>
  );
  return isPhone ? (
    <>
      {ask}
      {known}
    </>
  ) : (
    <Box row at="start" gap={40} pt={24}>
      {ask}
      <View style={{ flex: 1 }}>{known}</View>
    </Box>
  );
}
