import { Stack, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { type ReactElement, type ReactNode, useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { nowAt } from "../api/mistakes";
import { Queries } from "../api/query";
import { LookProvider, useLook } from "../look/look";
import { isBrowser, isIphone } from "../look/os";
import { isAndroidTablet } from "../look/tablet";
import { DialogHost } from "../platform/dialog";
import { Insets } from "../platform/insets";
import { useLetters } from "../platform/letters";
import { Broken } from "../screens/broken";
import { LockHost, UnderLock } from "../screens/locked";
import { useLinks } from "./go";
import { MenuHost } from "./menu";
import { type Pages, PagesProvider, usePages } from "./pages";
import { SayHost } from "./say";
import { useWhiteSigns } from "./signs";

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
            <SignsOfAndroid />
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

/** The clock and the battery are white where the page says so (kit/signs.tsx), and otherwise as the look wants it. */
function useSignStyle(): "light" | "dark" {
  const { dark } = useLook();
  return (useWhiteSigns() ?? dark) ? "light" : "dark";
}
/** An iPhone asks its page instead, below: what the app as a whole says there is not heard. */
function SignsOfAndroid() {
  const style = useSignStyle();
  return isIphone ? null : <StatusBar style={style} />;
}

/** Each page has a net of its own. The tabs have theirs inside. */
const inItsNet = ({ children, route }: { children: ReactElement; route: { name: string } }) =>
  route.name === "(tabs)" ? children : <Broken alone>{children}</Broken>;

/** Then the sheet lies on nothing, and kit/sheet-over.tsx draws what is seen. */
const drawsItself = isBrowser || isAndroidTablet;

/** Every page lies over the tabs. A sheet lies over the page that opened it. */
export function PageStack() {
  const { c, wide } = useLook();
  const { sheets, isTall } = usePages();
  const signs = useSignStyle();
  const place = usePathname();
  useEffect(() => nowAt(place), [place]);
  useLinks();
  return (
    <Stack
      screenLayout={inItsNet}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: c.page },
        ...(isIphone ? { statusBarStyle: signs } : {}),
      }}
    >
      <Stack.Screen name="(tabs)" />
      {sheets.map(({ name }) => (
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
                  sheetAllowedDetents: isTall(name, wide) ? [0.94] : "fitToContents",
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: c.sheet },
                }
          }
        />
      ))}
    </Stack>
  );
}
