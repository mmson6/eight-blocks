import { Stack, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { nowAt } from "../api/mistakes";
import { Queries } from "../api/query";
import { LookProvider, useLook } from "../look/look";
import { isBrowser } from "../look/os";
import { isAndroidTablet } from "../look/tablet";
import { DialogHost } from "../platform/dialog";
import { Insets } from "../platform/insets";
import { useLetters } from "../platform/letters";
import { Broken } from "../screens/broken";
import { LockHost, UnderLock } from "../screens/locked";
import { useCloseSheets } from "./go";
import { MenuHost } from "./menu";
import { type Pages, PagesProvider, usePages } from "./pages";
import { SayHost } from "./say";

/** What stands around every page of an app, and above it. */
export function Frame({ pages, children }: { readonly pages: Pages; readonly children: ReactNode }) {
  const isReady = useLetters();
  useEffect(() => {
    if (isReady) SplashScreen.hide();
  }, [isReady]);
  if (!isReady) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <PagesProvider value={pages}>
        <Insets>
          <LookProvider>
            <Signs />
            <Queries>
              <UnderLock>
                <Broken>{children}</Broken>
              </UnderLock>
              <MenuHost />
              <DialogHost />
              <SayHost />
              <LockHost />
            </Queries>
          </LookProvider>
        </Insets>
      </PagesProvider>
    </GestureHandlerRootView>
  );
}

/** The clock and the battery, wherever a page says nothing else about them. It stands first, so every page has the last word. */
function Signs() {
  const { dark } = useLook();
  return <StatusBar style={dark ? "light" : "dark"} />;
}

/** Then the sheet lies on nothing, and kit/sheet-over.tsx draws what is seen. */
const drawsItself = isBrowser || isAndroidTablet;

/** Every page lies over the tabs. A sheet lies over the page that opened it. */
export function PageStack() {
  const { c } = useLook();
  const { sheets } = usePages();
  const place = usePathname();
  useEffect(() => nowAt(place), [place]);
  useCloseSheets();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page } }}>
      <Stack.Screen name="(tabs)" />
      {sheets.map(({ name, tall }) => (
        <Stack.Screen
          key={name}
          name={name}
          options={
            drawsItself
              ? {
                  presentation: "transparentModal",
                  animation: isBrowser ? "none" : "fade",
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
