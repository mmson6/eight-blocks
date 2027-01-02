import { getTaste, home, setTasteFromOrders } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { know, renew, useAsk } from "@eightblocks/phone/api/query";
import { useAtOnce } from "@eightblocks/phone/api/use-at-once";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import { type LocationState, locationState } from "../area/find";
import { paths } from "../paths";

const LOCATION: Readonly<Record<LocationState, string>> = {
  yes: "While using",
  no: "Off",
  not_asked: "Not asked yet",
};

/** App 8.22. */
export function PrivacyScreen() {
  const me = useMe();
  const taste = useAsk(getTaste, {}, { keep: true, when: Boolean(me) }).data;
  const [tells, setTells] = useKept("tell_mistakes", true);
  const { wrong, save } = useAtOnce();
  const location = useLocationState();
  const learn = (on: boolean) => {
    if (!taste) return;
    know(getTaste, {}, { ...taste, fromOrders: on });
    save(
      async () => {
        await ask(setTasteFromOrders, { body: { on } });
        await renew(getTaste, home);
      },
      () => void renew(getTaste),
    );
  };
  return (
    <Page title="Privacy" home={paths.settings}>
      <Rows note="We do not sell data or show ads. Your location stays on the phone.">
        <Row
          title="Location"
          end={location ? LOCATION[location] : undefined}
          leaves
          hint="Opens the settings of your phone"
          onPress={() => void Linking.openSettings()}
        />
        <Row
          title="Tell us when the app breaks"
          sub="On which page, and nothing about you"
          control={
            <Switch
              label="Tell us when the app breaks"
              on={tells}
              onChange={(on) => {
                feel.tick();
                setTells(on);
              }}
            />
          }
        />
        {taste ? (
          <Row
            title="Suggestions from my orders"
            control={<Switch label="Suggestions from my orders" on={taste.fromOrders} onChange={learn} />}
          />
        ) : null}
      </Rows>
      <Wrong>{wrong}</Wrong>
      <Rows>
        <Row title="Privacy policy" to={paths.policy("privacy")} />
        {me ? <Row title="Get a copy of my data" to={paths.dataCopy} /> : null}
        {me ? <Row title="Delete my account" tone="danger" to={paths.leave} /> : null}
      </Rows>
    </Page>
  );
}

/** Also after somebody has been in the settings of the phone. */
function useLocationState(): LocationState | null {
  const [state, setState] = useState<LocationState | null>(null);
  useEffect(() => {
    const look = () => void locationState().then(setState);
    look();
    const listener = AppState.addEventListener("change", (now) => {
      if (now === "active") look();
    });
    return () => listener.remove();
  }, []);
  return state;
}
