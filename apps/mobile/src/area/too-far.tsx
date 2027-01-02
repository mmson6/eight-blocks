import { joinWaitlist, listCities } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe, useStatus } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { keep } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { paths } from "../paths";
import { CityMap } from "../platform/map";
import type { FarAway } from "./find";

export const farAway = makeShared<{ readonly far: FarAway | null }>({ far: null });

/** "Not near you yet" (App 1.21): what is still possible, and one notice on the day we open there. */
export function TooFarScreen() {
  const router = useRouter();
  const me = useMe();
  const status = useStatus().data;
  const { far } = farAway.useNow();
  const [email, setEmail] = useState("");
  const [asks, setAsks] = useState(false);
  const [told, setTold] = useState(false);
  const press = usePress();
  const market = status?.markets.find((m) => m.slug === far?.market) ?? status?.markets[0];
  const city = useAsk(listCities, { query: {} }, { fresh: 3600 }).data?.cities.find(
    (c) => c.slug === market?.slug,
  );
  const states = market ? w.stateName(market.region) : "";
  const around = () => {
    keep("welcomed", true);
    router.dismissTo(paths.today);
  };
  const tell = () => {
    if (!me && !asks) return setAsks(true);
    if (!me && !w.isEmail(email)) return press.say("Type your email, like name@example.com.");
    void press.run(async () => {
      await ask(joinWaitlist, {
        body: {
          about: "area_opens",
          words: far?.name ?? "Near this phone",
          market: far?.market ?? null,
          ...(me ? {} : { email: email.trim() }),
        },
      });
      feel.done();
      setTold(true);
      say("We will tell you once");
    });
  };
  return (
    <Page
      title="Not near you yet"
      sub={far?.name ?? undefined}
      home={paths.today}
      footer={
        <>
          {told ? (
            <Button kind="soft" icon="check" off>
              You are on the list
            </Button>
          ) : (
            <Button icon="bell" onPress={tell} busy={press.busy}>
              Tell me when you open here
            </Button>
          )}
          <Button kind="plain" onPress={around}>
            Look around anyway
          </Button>
        </>
      }
    >
      {far && market ? (
        <View style={{ height: 300, borderRadius: byOs(28, 24), overflow: "hidden" }}>
          <CityMap
            here={far.at}
            pins={[]}
            center={far.at}
            miles={Math.max(20, far.miles * 1.2)}
            label={`${market.name}, ${far.miles} mi`}
          />
        </View>
      ) : null}
      {market ? (
        <T k="body" tone="soft">
          {`No roaster within ${city?.nearbyMiles ?? 40} miles takes orders here. We start in the ${market.name} area. Our roasters ship within ${states}, and you can pick up at any of them when you visit.`}
        </T>
      ) : null}
      {asks && !told ? (
        <Fields note="One email on the day we open there. Then we forget it.">
          <EmailField value={email} onChange={setEmail} autoFocus onSubmitEditing={tell} />
        </Fields>
      ) : null}
      <Wrong>{press.wrong}</Wrong>
      <Rows>
        <Row
          icon="pin"
          sign="brown"
          title="Use another place"
          sub={`A friend or an office in ${states}`}
          to={paths.typeArea}
        />
      </Rows>
    </Page>
  );
}
