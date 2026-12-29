import { listRoasters } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { BigSign } from "@eightblocks/phone/kit/big-sign";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { View } from "react-native";
import { around } from "../area/around";
import { useFindMe } from "../area/use-find-me";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { CityMap } from "../platform/map";
import { pinsOf } from "../roaster/pins";

/** "Which roasters are close to you?" (App 1.5): why we ask, before the phone asks. */
export function WhereScreen() {
  const go = useGo();
  const here = useHere();
  const map = useAsk(
    listRoasters,
    { query: { market: here?.market ?? "", open: "1", count: 60 } },
    { when: here !== null, fresh: 600 },
  ).data;
  const pins = map ? pinsOf(map.pins, map.market.today) : [];
  const me = useFindMe({ near: () => go(paths.startTaste(1)) });
  return (
    <Page
      home={paths.welcome}
      footer={
        <>
          <Button onPress={me.locate} busy={me.busy}>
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
        {me.says ? <T k="body">{me.says}</T> : null}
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
