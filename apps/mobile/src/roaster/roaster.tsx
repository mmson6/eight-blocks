import type { RoasterPage } from "@eightblocks/contracts";
import { fileAt } from "@eightblocks/phone/api/site";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded, StaleLine } from "@eightblocks/phone/kit/loaded";
import { GUTTER, Page } from "@eightblocks/phone/kit/page";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Section, Strip } from "@eightblocks/phone/kit/section";
import { T } from "@eightblocks/phone/kit/text";
import { edgeOf, fieldOf } from "@eightblocks/phone/look/colors";
import { PAGE_WIDTH, useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BagSign } from "../kit/tops";
import { paths } from "../paths";
import { CoffeeGrid, OneCoffee } from "../shop/coffee-grid";
import { NearbyToday } from "../shop/nearby";
import { roasterPage, shareThis } from "../shop/share";
import { whereText } from "../shop/words";
import { useFollow } from "./follow";
import { Listing } from "./listing";
import { useRoaster } from "./use-roaster";
import { openText } from "./words";

/** The page of one roaster (App 3.11), away (3.35), or not here yet (3.24). */
export function RoasterScreen() {
  const { shop = "" } = useLocalSearchParams<{ shop: string }>();
  const page = useRoaster(shop);
  const r = page.data;
  const share = (
    <Round
      icon={isIphone ? "share" : "shareAndroid"}
      label="Share"
      onPress={() => void shareThis({ title: r?.name ?? "", url: roasterPage(shop) })}
    />
  );
  if (!r)
    return (
      <Page home={paths.shop}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  if (r.kind === "listing") return <Listing roaster={r} share={share} onRefresh={page.refetch} />;
  const [photo] = r.photos;
  return (
    <Page
      home={paths.shop}
      right={
        <>
          {share}
          <BagSign />
        </>
      }
      {...(photo
        ? { top: <Head roaster={r} photo={photo} />, topHeight: HEAD, topIsDark: true }
        : { title: r.name, sub: underName(r) })}
      onRefresh={page.refetch}
    >
      <StaleLine of={page} />
      {r.warnings.map((warning) => (
        <Rows key={warning.id}>
          <Row
            icon="warning"
            sign="red"
            title={`Please do not drink ${warning.coffee}`}
            sub={`Roasted ${w.day(warning.roastedOn)}. Press to see what to do`}
            to={paths.recall(warning.id)}
          />
        </Rows>
      ))}
      {r.away ? <Away roaster={r} /> : <Open roaster={r} />}
      <Rows>
        <Row
          title={`About ${w.shortShop(r.name)}`}
          sub="Hours, shipping, their story"
          to={paths.about(r.slug)}
        />
      </Rows>
    </Page>
  );
}

const underName = (r: RoasterPage): string => {
  const where = whereText(r.area?.name ?? r.town, r.miles);
  // On a break they take no orders. Their door can be open all the same, and somebody may still have a bag there.
  const open = r.away
    ? `No new orders ${r.away.until ? `until ${w.day(r.away.until, r.market.today)}` : "right now"}`
    : openText(r);
  return [where, open].filter(Boolean).join(". ");
};

const HEAD = 306;
/** Their shop from outside, with the name on it. */
function Head({
  roaster: r,
  photo,
}: {
  readonly roaster: RoasterPage;
  readonly photo: { readonly url: string };
}) {
  const insets = useSafeAreaInsets();
  const { width, large } = useLook();
  return (
    <View style={{ height: HEAD + insets.top, justifyContent: "flex-end" }}>
      <Photo
        source={{ uri: fileAt(photo.url) }}
        style={{ position: "absolute", inset: 0 }}
        transition={150}
        alt={`The shop of ${r.name}`}
      />
      <View
        style={{
          position: "absolute",
          inset: 0,
          // Large words reach higher up.
          backgroundImage: large
            ? "linear-gradient(180deg, rgba(14,15,17,0.38) 0%, rgba(14,15,17,0.3) 28%, rgba(14,15,17,0.6) 52%, rgba(14,15,17,0.8) 100%)"
            : "linear-gradient(180deg, rgba(14,15,17,0.38) 0%, rgba(14,15,17,0) 34%, rgba(14,15,17,0) 48%, rgba(14,15,17,0.72) 100%)",
        }}
      />
      <Box gap={2} pb={18} style={{ paddingHorizontal: Math.max(GUTTER, (width - PAGE_WIDTH) / 2) }}>
        <T k="h1" color="#FFFFFF">
          {r.name}
        </T>
        <T color="#FFFFFF">{underName(r)}</T>
      </Box>
    </View>
  );
}

function Open({ roaster: r }: { readonly roaster: RoasterPage }) {
  const go = useGo();
  const { today } = r.market;
  const { large } = useLook();
  const follow = useFollow(r);
  return (
    <>
      <Box row={!large} gap={10}>
        <Button
          flex={!large}
          kind="soft"
          icon={r.following ? "check" : "bell"}
          onPress={follow.press}
          busy={follow.busy}
        >
          {r.following ? "Following" : "Follow"}
        </Button>
        {r.street ? (
          <Button flex={!large} kind="soft" icon="pin" onPress={() => go(paths.directions(r.slug))}>
            Directions
          </Button>
        ) : null}
      </Box>
      {r.plan.length > 0 ? (
        <Section title="Next roasts" all={paths.schedule(r.slug)} allSays="Full schedule">
          <Week roaster={r} />
        </Section>
      ) : null}
      {r.ready.length > 0 ? (
        <Section
          title="Ready now"
          sub={r.ready[0]?.ready ? `Roasted ${w.day(r.ready[0].ready, today)}` : undefined}
        >
          <Strip>
            {r.ready.map((c) => (
              <OneCoffee key={c.id} coffee={c} today={today} width={176} onMenu />
            ))}
          </Strip>
        </Section>
      ) : null}
      {r.plan.map((line) => {
        const coffees = line.coffees.flatMap((c) => r.fromRoasts.find((x) => x.slug === c.slug) ?? []);
        // A coffee that is roasted twice a week stands under its next day only.
        const mine = coffees.filter((c) => c.roast?.on === line.on);
        return mine.length > 0 ? (
          <Section
            key={line.on}
            title={w.longDay(line.on)}
            sub={`Order by ${w.deadline(line.orderBy, r.timeZone, today)}`}
          >
            <CoffeeGrid coffees={mine} today={today} onMenu />
          </Section>
        ) : null;
      })}
      {r.counterItems.length > 0 ? (
        <Rows title="Only at the counter">
          {r.counterItems.map((i) => (
            <Row key={i.name} title={i.name} end={`${i.isFrom ? "from " : ""}${w.price(i.priceCents)}`} />
          ))}
        </Rows>
      ) : null}
    </>
  );
}

/** The next seven days. A roast day has the color of its first coffee. */
function Week({ roaster: r }: { readonly roaster: RoasterPage }) {
  const { today } = r.market;
  const { c } = useLook();
  const first = r.plan[0]?.on === today ? today : w.plusDays(today, 1);
  const days = Array.from({ length: 7 }, (_, i) => w.plusDays(first, i));
  return (
    <Press to={paths.schedule(r.slug)} feel="card" silent>
      <Box row spread="between">
        {days.map((day) => {
          const line = r.plan.find((l) => l.on === day);
          const field = line?.coffees[0] ? fieldOf(line.coffees[0].look.color) : null;
          return (
            <Box
              key={day}
              at="center"
              spread="center"
              gap={2}
              w={48}
              h={64}
              round={byOs(20, 18)}
              {...(field ? { bg: field.field, style: edgeOf(field.field, c.page, c.soft) } : {})}
            >
              <T k="tiny" w={600} color={field?.ink ?? c.soft} maxFontSizeMultiplier={1.2}>
                {w.weekdayName(day).charAt(0)}
              </T>
              <T k="card" w={field ? 700 : 400} color={field?.ink ?? c.soft} maxFontSizeMultiplier={1.2}>
                {w.dayNumber(day)}
              </T>
            </Box>
          );
        })}
      </Box>
    </Press>
  );
}

function Away({ roaster: r }: { readonly roaster: RoasterPage }) {
  const { c } = useLook();
  const follow = useFollow(r);
  const { until, why } = r.away ?? { until: null, why: null };
  return (
    <>
      <Box bg={c.card} round={byOs(28, 24)} p={18} gap={12}>
        <T k="card">{until ? `Back on ${w.longDay(until)}` : "On a break"}</T>
        <T tone="soft">
          {`${why ? `${why.replace(/\.?$/, ".")} ` : ""}You can order again when they are back. Orders you already placed are not affected.`}
        </T>
        {r.id ? <follow.TellMeBack id={r.id} /> : null}
      </Box>
      <NearbyToday not={r.slug} />
    </>
  );
}
