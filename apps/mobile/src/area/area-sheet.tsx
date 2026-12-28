import { useRouter } from "expo-router";
import { useState } from "react";
import { Box } from "../kit/box";
import { useGo } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { Row, Rows } from "../kit/rows";
import { SearchBox } from "../kit/search-box";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { useArea, useHere, useStatus } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { useSlow } from "../platform/slow";
import { areaOf, findMe, placeOf, useAreas } from "./find";
import { byDistance } from "./miles";
import { farAway } from "./too-far";

const CLOSE_BY = 6;

/** "Your area" (App 3.7): it sorts what is near, and it is the only thing we know about where somebody is. */
export function AreaSheet() {
  const router = useRouter();
  const go = useGo();
  const here = useHere();
  const status = useStatus().data;
  const [area, setArea] = useArea();
  const [typed, setTyped] = useState("");
  const [looking, setLooking] = useState<"no" | "asks" | "refused" | "failed">("no");
  const words = useSlow(typed);
  const page = useAreas(here?.market, words);
  const all = useAreas(here?.market, "").data;

  const locate = async () => {
    setLooking("asks");
    const found = await findMe();
    if (found.kind === "near") {
      feel.done();
      setArea(found.area);
      router.back();
    } else if (found.kind === "far") {
      farAway.set({ far: found.far });
      router.back();
      go(paths.tooFar);
    } else setLooking(found.kind);
  };
  return (
    <Sheet title="Your area" tall>
      <SearchBox value={typed} onChange={setTyped} says="Neighborhood or ZIP" />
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
                  busy={looking === "asks"}
                  onPress={() => void locate()}
                  {...(looking === "refused"
                    ? { sub: "Your phone keeps it to itself. That is fine: type your area." }
                    : looking === "failed"
                      ? { sub: "Your phone did not find it. Type your area." }
                      : {})}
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
                      router.back();
                      go(paths.tooFar);
                    }}
                  />
                ) : null}
              </Rows>
              {words.trim() && shown.length === 0 && !far ? (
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
