import { Box } from "@eightblocks/phone/kit/box";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { SearchBox } from "@eightblocks/phone/kit/search-box";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useStatus } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useSlow } from "@eightblocks/phone/platform/slow";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";
import { areaOf, placeOf, useAreas } from "./find";
import { byDistance } from "./miles";
import { farAway } from "./too-far";
import { useFindMe } from "./use-find-me";

const CLOSE_BY = 6;

/** "Your area" (App 3.7): it sorts what is near, and it is the only thing we know about where somebody is. */
export function AreaSheet() {
  const router = useRouter();
  const go = useGo();
  const here = useHere();
  const status = useStatus().data;
  const [area, setArea] = useArea();
  const [typed, setTyped] = useState("");
  const words = useSlow(typed);
  const page = useAreas(here?.market, words);
  const all = useAreas(here?.market, "").data;

  const me = useFindMe({ near: () => router.back() });
  return (
    <Sheet title="Your area" tall>
      <SearchBox value={typed} onChange={setTyped} says="Neighborhood or ZIP" most={60} />
      <Loaded of={page}>
        {({ areas, far, market }) => {
          const from = placeOf(all, area?.slug);
          const chosen = areas.find((a) => a.slug === area?.slug);
          const others = areas.filter((a) => a !== chosen);
          const shown = words.trim()
            ? areas.slice(0, 20)
            : [...(chosen ? [chosen] : []), ...(from ? byDistance(from, others) : others).slice(0, CLOSE_BY)];
          return (
            <Box gap={16}>
              <Rows>
                <Row
                  icon="arrow"
                  title="Use my location"
                  tone="link"
                  busy={me.busy}
                  onPress={me.locate}
                  sub={me.says ?? undefined}
                />
                {shown.map((a) => (
                  <Row
                    key={a.slug}
                    title={a.name}
                    sub={a.zips.slice(0, 3).join(", ") || a.town}
                    on={a.slug === area?.slug}
                    onPress={() => {
                      feel.tick();
                      setArea(areaOf(market.slug, a));
                      router.back();
                    }}
                  />
                ))}
                {far ? (
                  <Row
                    title={far.name}
                    sub={`${Math.round(far.miles)} miles from ${market.name}. No roaster near there yet`}
                    onPress={() => {
                      farAway.set({ far: { ...far, city: market.name, market: market.slug } });
                      go(paths.tooFar);
                    }}
                  />
                ) : null}
              </Rows>
              {words.trim() && shown.length === 0 && !far && !page.isPlaceholderData ? (
                <T tone="soft">{`We do not know “${words.trim()}”. Try a ZIP code or another name.`}</T>
              ) : null}
              {status?.moreCities ? (
                <Rows>
                  <Row title="Another city" sub={market.name} to={paths.cities} />
                </Rows>
              ) : null}
              <T k="note" tone="soft">
                Distance and “nearby” use this area. Your exact location stays on your phone.
              </T>
            </Box>
          );
        }}
      </Loaded>
    </Sheet>
  );
}
