import { usePress } from "@eightblocks/phone/api/use-press";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import type { LookChoice } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { RATE_PAGE } from "@eightblocks/phone/platform/store-page";
import * as w from "@eightblocks/words";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { Linking } from "react-native";
import { useBrewSettings } from "../brew/settings";
import { signOut } from "../me/sign-out";
import { useArea } from "../me/visitor";
import { paths } from "../paths";
import { LOOKS } from "./look";

/** App 8.16. What belongs to the phone works without an account, too. */
export function SettingsScreen() {
  const router = useRouter();
  const me = useMe();
  const [area] = useArea();
  const [look] = useKept<LookChoice>("look", "phone");
  const { settings } = useBrewSettings();
  const { busy, wrong, run } = usePress();
  const leave = () =>
    askUser({
      title: "Sign out?",
      text: "Your shelf and orders stay in your account.",
      buttons: [
        { name: "Stay", kind: "cancel" },
        {
          name: "Sign out",
          kind: "danger",
          run: () =>
            void run(signOut, (error) =>
              error.code === "no_answer" ? "Without a signal you stay signed in. Please try again." : null,
            ).then((isOut) => {
              if (!isOut) return;
              router.dismissTo(paths.today);
              say("You are signed out");
            }),
        },
      ],
    });
  return (
    <Page title="Settings" home={paths.you}>
      <Rows>
        {me ? <Row icon="bell" sign="red" title="Notifications" to={paths.noticeSettings} /> : null}
        <Row icon="sun" sign="ink" title="Look" end={LOOKS[look].name} to={paths.look} />
        <Row icon="pin" title="Area" end={area ? w.shorten(area.name, 22) : "All of it"} to={paths.area} />
        <Row
          icon="clock"
          sign="brown"
          title="Brewing"
          end={`${settings.ounces ? "Ounces" : "Grams"}, ${settings.celsius ? "°C" : "°F"}`}
          to={paths.brewSettings}
        />
      </Rows>
      <Rows>
        {me ? <Row icon="face" sign="green" title="Sign-in" to={paths.signInWays} /> : null}
        <Row icon="lock" sign="steel" title="Privacy" to={paths.privacy} />
      </Rows>
      <Rows>
        <Row icon="help" sign="gray" title="Help" to={paths.help} />
        <Row icon="receipt" sign="gray" title="Terms and policies" to={paths.legal} />
        {RATE_PAGE ? (
          <Row
            icon="star"
            sign="yellow"
            title="Rate the app"
            onPress={() => void Linking.openURL(RATE_PAGE as string)}
          />
        ) : null}
        <Row icon="shop" sign="brown" title="I run a roastery" to={paths.forRoasters} />
      </Rows>
      {me ? (
        <Rows>
          <Row title="Sign out" tone="danger" onPress={leave} off={busy} />
        </Rows>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <T k="tiny" tone="soft">
        {`${Constants.expoConfig?.name ?? ""} ${versionSays()}`}
      </T>
    </Page>
  );
}

/** "1.0.0 (214)": the number in brackets counts the builds. Whoever writes to us can tell it. */
const versionSays = (): string => {
  const build = byOs(
    Constants.expoConfig?.ios?.buildNumber,
    Constants.expoConfig?.android?.versionCode?.toString(),
  );
  return `${Constants.expoConfig?.version ?? ""}${build ? ` (${build})` : ""}`;
};
