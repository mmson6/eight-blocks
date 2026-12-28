import { listRoasters } from "@eightblocks/contracts";
import { useState } from "react";
import { View } from "react-native";
import { useAsk } from "../api/query";
import { around } from "../area/around";
import { findMe } from "../area/find";
import { farAway } from "../area/too-far";
import { BigSign } from "../kit/big-sign";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { useGo } from "../kit/go";
import { Page } from "../kit/page";
import { T } from "../kit/text";
import { byOs } from "../look/os";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { CityMap } from "../platform/map";
import { pinsOf } from "../roaster/pins";

/** "Which roasters are close to you?" (App 1.5): why we ask, before the phone asks. */
export function WhereScreen() {
  const go = useGo();
  const here = useHere();
  const [, setArea] = useArea();
  const [state, setState] = useState<"idle" | "asks" | "refused" | "failed">("idle");
  const map = useAsk(
    listRoasters,
    { query: { market: here?.market ?? "", open: "1", count: 60 } },
    { when: here !== null, fresh: 600 },
  ).data;
  const pins = map ? pinsOf(map.pins, map.market.today) : [];
  const locate = async () => {
    setState("asks");
    const found = await findMe();
    setState(found.kind === "refused" || found.kind === "failed" ? found.kind : "idle");
    if (found.kind === "near") {
      feel.done();
      setArea(found.area);
      go(paths.startTaste(1));
    } else if (found.kind === "far") {
      farAway.set({ far: found.far });
      go(paths.tooFar);
    }
  };
  return (
    <Page
      home={paths.welcome}
      footer={
        <>
          <Button onPress={() => void locate()} busy={state === "asks"}>
            Use my location
          </Button>
          <Button kind="plain" to={paths.typeArea}>
            Type a neighborhood
          </Button>
        </>
      }
    >
      <Box gap={18} pt={byOs(20, 4)}>
        <BigSign icon="arrow" />
        <T k="h1">Which roasters are close to you?</T>
        <T k="body" tone="soft">
          We use your location to sort roasters by distance. It stays on your phone.
        </T>
        {state === "refused" ? (
          <T k="body">Your phone keeps it to itself. That is fine: type your neighborhood.</T>
        ) : state === "failed" ? (
          <T k="body">Your phone did not find it. Type your neighborhood.</T>
        ) : null}
      </Box>
      <View
        style={{ height: 280, borderRadius: byOs(28, 24), overflow: "hidden" }}
        pointerEvents="none"
        aria-hidden
      >
        {map ? (
          <CityMap
            pins={pins}
            {...around(
              pins.map((p) => p.at),
              map.market.center,
            )}
          />
        ) : null}
      </View>
    </Page>
  );
}
