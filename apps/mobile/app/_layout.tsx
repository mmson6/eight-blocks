import { hearOfMistakes } from "@eightblocks/phone/api/mistakes";
import { Frame, PageStack } from "@eightblocks/phone/kit/frame";
import * as SplashScreen from "expo-splash-screen";
import { NoticesHost } from "../src/me/notices-host";
import { pages } from "../src/sheets";

void SplashScreen.preventAutoHideAsync();
hearOfMistakes();
// Only in a version that talks to `pnpm demo` (scripts/on.mjs). In an app for people this line and its file are gone.
if (process.env.EXPO_PUBLIC_PRETEND === "yes")
  require("@eightblocks/phone/platform/pretend").followItsClock();

export default function Root() {
  return (
    <Frame pages={pages}>
      <PageStack />
      <NoticesHost />
    </Frame>
  );
}
