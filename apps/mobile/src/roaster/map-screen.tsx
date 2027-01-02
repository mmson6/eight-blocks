import { listRoasters, type RoasterLine } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { fileAt } from "@eightblocks/phone/api/site";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { useBack, useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { OnSheet, useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { placeOf, useAreas } from "../area/find";
import { useFindMe } from "../area/use-find-me";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";
import { CityMap } from "../platform/map";
import { whereText } from "../shop/words";
import { RoasterRow } from "./line";
import { pinsOf } from "./pins";

/** The map with a list below it (App 3.8), and one roaster that is picked (3.9). */
export function MapScreen() {
  const { c, width, height, wide } = useLook();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.shop);
  const go = useGo();
  const here = useHere();
  const [area] = useArea();
  const areas = useAreas(here?.market, "").data;
  const [picked, setPicked] = useState<string | null>(null);
  const [below, setBelow] = useState(0);
  const query = { market: here?.market ?? "", ...(here?.near ? { near: here.near } : {}) };
  const all = useAsk(listRoasters, { query: { ...query, count: 60 } }, { when: here !== null });
  const open = useAsk(listRoasters, { query: { ...query, open: "1", count: 60 } }, { when: here !== null });

  const place = area ? placeOf(areas, area.slug) : null;
  const center = place ?? all.data?.market.center ?? null;
  const pins = all.data ? pinsOf(all.data.pins, all.data.market.today) : [];
  const chosen = [...(open.data?.roasters ?? []), ...(all.data?.roasters ?? [])].find(
    (r) => r.slug === picked,
  );
  // Who is picked stands in the middle, and otherwise the closest three do.
  const shown = open.data?.roasters.slice(0, 3) ?? [];
  const farthest = Math.max(2, ...shown.map((r) => r.miles ?? 4));
  const { locate } = useFindMe({ no: () => say("Your phone did not say where it is") });
  const panel = wide ? { left: 20, width: 400 } : { left: byOs(8, 0), right: byOs(8, 0) };
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      {center ? (
        <CityMap
          pins={pins}
          here={place}
          center={chosen?.at ?? center}
          miles={Math.min(30, farthest * 2.2 * (width > 600 ? 1.6 : 1))}
          picked={picked}
          onPick={setPicked}
          below={below}
        />
      ) : null}
      <Box
        row
        spread="between"
        pointerEvents="box-none"
        style={{ position: "absolute", top: insets.top + byOs(4, 8), left: byOs(16, 8), right: byOs(16, 8) }}
      >
        <Floating>
          <Round icon={isIphone ? "back" : "backArrow"} label="Back" onPress={back} />
        </Floating>
        <Floating>
          <Round icon="arrow" label="My location" onPress={locate} />
        </Floating>
      </Box>
      <View
        onLayout={(e) => setBelow(e.nativeEvent.layout.height)}
        style={{
          position: "absolute",
          ...panel,
          bottom: byOs(Math.max(insets.bottom - 26, 8), 0),
          backgroundColor: c.sheet,
          borderTopLeftRadius: byOs(38, 28),
          borderTopRightRadius: byOs(38, 28),
          borderBottomLeftRadius: byOs(46, 0),
          borderBottomRightRadius: byOs(46, 0),
          paddingHorizontal: 20,
          paddingTop: 22,
          paddingBottom: byOs(20, insets.bottom + 16),
          boxShadow: `0px 6px 24px ${c.shadow}`,
        }}
      >
        <View
          style={{
            position: "absolute",
            top: 6,
            alignSelf: "center",
            width: 36,
            height: 5,
            borderRadius: 3,
            backgroundColor: c.faint,
          }}
        />
        <OnSheet>
          {/* In very large letters three roasters are longer than the phone, and the map would be gone. */}
          <ScrollView
            style={{ flexGrow: 0, maxHeight: height * 0.6, marginHorizontal: -20 }}
            contentContainerStyle={{ paddingHorizontal: 20 }}
            showsVerticalScrollIndicator={false}
            alwaysBounceVertical={false}
          >
            <Loaded of={all}>
              {({ market, inAll, open: openNow }) =>
                chosen ? (
                  <Picked
                    roaster={chosen}
                    today={market.today}
                    onDirections={() => go(paths.directions(chosen.slug))}
                  />
                ) : (
                  <Box gap={14}>
                    <Box row spread="between">
                      <Box flex>
                        <T k="h2">{w.count(inAll, "roaster")}</T>
                        <T k="small" tone="soft">
                          {`${openNow} ${openNow === 1 ? "takes" : "take"} orders here`}
                        </T>
                      </Box>
                      <Press
                        to={paths.roasters}
                        label="All roasters as a list"
                        style={{
                          minHeight: 44,
                          minWidth: 44,
                          alignItems: "flex-end",
                          justifyContent: "center",
                        }}
                      >
                        <T tone="link" w={byOs(400, 500)}>
                          List
                        </T>
                      </Press>
                    </Box>
                    <Rows inset={80}>
                      {shown.map((r) => (
                        <RoasterRow
                          key={r.slug}
                          roaster={r}
                          today={market.today}
                          onPress={() => (r.at ? setPicked(r.slug) : go(paths.roaster(r.slug)))}
                        />
                      ))}
                    </Rows>
                  </Box>
                )
              }
            </Loaded>
          </ScrollView>
        </OnSheet>
      </View>
    </View>
  );
}

/** On Android a sign has no ground of its own, and on a map it needs one. */
function Floating({ children }: { readonly children: React.ReactNode }) {
  const { c } = useLook();
  if (isIphone) return children;
  return (
    <View style={{ backgroundColor: c.page, borderRadius: 24, boxShadow: `0px 2px 8px ${c.shadow}` }}>
      {children}
    </View>
  );
}

function Picked({
  roaster: r,
  today,
  onDirections,
}: {
  readonly roaster: RoasterLine;
  readonly today: string;
  readonly onDirections: () => void;
}) {
  const { large } = useLook();
  const does =
    r.ready > 0
      ? `${w.count(r.ready, "coffee")} ready now`
      : r.nextRoast
        ? `Roasts ${w.when(r.nextRoast, today)}`
        : null;
  return (
    <Box gap={16}>
      <Box row gap={14}>
        {r.photo ? (
          <Photo
            source={{ uri: fileAt(r.photo.url) }}
            style={{ width: 88, height: 88, borderRadius: 20 }}
            alt=""
          />
        ) : r.look ? (
          <Thumb look={r.look} size={88} />
        ) : null}
        <Box flex gap={2}>
          <T k="card">{r.name}</T>
          <T k="small" tone="soft">
            {whereText(r.area, r.miles)}
          </T>
          {does ? (
            <T k="small" tone={r.ready > 0 ? "link" : "soft"} w={r.ready > 0 ? 600 : 400}>
              {does}
            </T>
          ) : null}
          {!r.open ? (
            <T k="small" tone="soft">
              {r.away ? "Takes a break" : "Not here yet"}
            </T>
          ) : null}
        </Box>
      </Box>
      <Box row={!large} gap={10}>
        <Button flex={!large} to={paths.roaster(r.slug)}>
          {r.open ? "See coffees" : "See more"}
        </Button>
        <Button flex={!large} kind="soft" onPress={onDirections}>
          Directions
        </Button>
      </Box>
    </Box>
  );
}
