import { Stack, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { nowAt } from "../src/api/mistakes";
import { Queries } from "../src/api/query";
import { MenuHost } from "../src/kit/menu";
import { SayHost } from "../src/kit/say";
import { LookProvider, useLook } from "../src/look/look";
import { isBrowser } from "../src/look/os";
import { NoticesHost } from "../src/me/notices-host";
import { DialogHost } from "../src/platform/dialog";
import { Insets } from "../src/platform/insets";
import { useLetters } from "../src/platform/letters";
import { Broken } from "../src/screens/broken";
import { LockHost, UnderLock } from "../src/screens/locked";
import { sheets } from "../src/sheets";

void SplashScreen.preventAutoHideAsync();
// Only in a version that talks to `pnpm demo` (scripts/on.mjs). In an app for people this line and its file are gone.
if (process.env.EXPO_PUBLIC_PRETEND === "yes") require("../src/platform/pretend").followItsClock();

export default function Root() {
  const isReady = useLetters();
  useEffect(() => {
    if (isReady) SplashScreen.hide();
  }, [isReady]);
  if (!isReady) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Insets>
        <LookProvider>
          <Queries>
            <UnderLock>
              <Broken>
                <Pages />
                <NoticesHost />
              </Broken>
            </UnderLock>
            <MenuHost />
            <DialogHost />
            <SayHost />
            <LockHost />
          </Queries>
        </LookProvider>
      </Insets>
    </GestureHandlerRootView>
  );
}

/** Every page lies over the tabs. A sheet lies over the page that opened it. */
function Pages() {
  const { c } = useLook();
  const place = usePathname();
  useEffect(() => nowAt(place), [place]);
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page } }}>
      <Stack.Screen name="(tabs)" />
      {sheets.map(({ name, tall }) => (
        <Stack.Screen
          key={name}
          name={name}
          options={
            isBrowser
              ? {
                  presentation: "transparentModal",
                  animation: "none",
                  contentStyle: { backgroundColor: "transparent" },
                }
              : {
                  presentation: "formSheet",
                  sheetAllowedDetents: tall ? [0.94] : "fitToContents",
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: c.sheet },
                }
          }
        />
      ))}
    </Stack>
  );
}
