import { Box } from "@eightblocks/phone/kit/box";
import { useBack } from "@eightblocks/phone/kit/go";
import { KeepInSight, useKeepInSight } from "@eightblocks/phone/kit/in-sight";
import { Logo } from "@eightblocks/phone/kit/logo";
import { Page } from "@eightblocks/phone/kit/page";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Signs } from "@eightblocks/phone/kit/signs";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { isIphone } from "@eightblocks/phone/look/os";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClockLine } from "../kit/clock-line";
import { useShape } from "../kit/shape";
import { paths } from "../paths";

export const WHITE = "#FFFFFF";
const TRAY = require("../../assets/photos/tray.jpg") as number;
const DARK =
  "linear-gradient(to bottom, rgba(12,10,8,0.42) 0%, rgba(12,10,8,0.18) 34%, rgba(12,10,8,0.82) 100%)";

/** The first sign-in makes an account, so this stands on every page with a button that does it. */
export function Agrees({ color }: { readonly color?: string }) {
  const { c } = useLook();
  const isPhone = useShape() === "phone";
  return (
    <Press
      onPress={() => openOnTheWebsite("/terms")}
      style={{ minHeight: 44, justifyContent: "center", alignSelf: "center" }}
    >
      <T k="tiny" color={color ?? c.soft} center>
        {`By continuing you agree${isPhone ? "\n" : " "}to our terms and our privacy policy.`}
      </T>
    </Press>
  );
}

/** Coffee in the tray of a roaster, with our name on it. */
export function Beans({ children }: { readonly children?: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#1A1410", overflow: "hidden" }}>
      <Photo source={TRAY} alt="" style={{ position: "absolute", inset: 0 }} />
      <View style={{ position: "absolute", inset: 0, backgroundImage: DARK }} />
      {children}
    </View>
  );
}

/**
 * A page before somebody is in. On a phone a page like all others. On a tablet the picture stands beside it, or above it when the tablet stands.
 * `words`: what stands on the picture.
 */
export function StartFrame({
  words,
  title,
  sub,
  back,
  footer,
  gap = 16,
  children,
}: {
  readonly words: string;
  readonly title?: string;
  readonly sub?: string;
  /** Where "back" leads. Without it there is no way back. */
  readonly back?: Href;
  readonly footer?: ReactNode;
  readonly gap?: number;
  readonly children?: ReactNode;
}) {
  const shape = useShape();
  if (shape === "phone")
    return (
      <Page
        title={title}
        sub={sub}
        leave={back ? "back" : "none"}
        home={back ?? paths.start}
        gap={gap}
        footer={footer}
      >
        {children}
      </Page>
    );
  return (
    <OnTablet words={words} title={title} sub={sub} back={back} footer={footer} gap={gap}>
      {children}
    </OnTablet>
  );
}

/** The button that sends what somebody types stands so far below the field. Both should be above the keyboard. */
const FIELD_TO_BUTTON = 140;

function OnTablet({
  words,
  title,
  sub,
  back,
  footer,
  gap,
  children,
}: {
  readonly words: string;
  readonly title: string | undefined;
  readonly sub: string | undefined;
  readonly back: Href | undefined;
  readonly footer: ReactNode;
  readonly gap: number;
  readonly children: ReactNode;
}) {
  const { c, dark } = useLook();
  const insets = useSafeAreaInsets();
  const isWide = useShape() === "wide";
  const leave = useBack(back ?? paths.start);
  const sight = useKeepInSight({ above: 0, below: FIELD_TO_BUTTON });
  return (
    <View style={{ flex: 1, flexDirection: isWide ? "row" : "column", backgroundColor: c.page }}>
      <Signs white={!isWide || dark} />
      <View style={isWide ? { width: "43%" } : { height: "34%" }}>
        <Beans>
          <View style={{ position: "absolute", left: 38, top: insets.top + 22 }}>
            <Logo height={26} cup={WHITE} name={WHITE} />
          </View>
          <View
            style={{ position: "absolute", left: 38, right: 30, bottom: (isWide ? insets.bottom : 0) + 34 }}
          >
            <T
              k="hero"
              color={WHITE}
              style={{ fontSize: isWide ? 46 : 38, lineHeight: isWide ? 50 : 42, letterSpacing: -1.3 }}
            >
              {words}
            </T>
          </View>
          {isWide ? <ClockLine ground="#1A1410" /> : null}
        </Beans>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "web" ? undefined : "padding"}>
        <KeepInSight value={sight.bring}>
          <ScrollView
            ref={sight.scroll}
            innerViewRef={sight.page}
            onLayout={sight.onLayout}
            onScroll={(e) => sight.onMove(e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={32}
            contentInsetAdjustmentBehavior="never"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: isWide ? "center" : "flex-start",
              paddingTop: (isWide ? insets.top : 0) + (back ? 84 : 40),
              paddingBottom: Math.max(insets.bottom, 18) + 20,
              paddingHorizontal: 48,
            }}
          >
            <Box
              gap={gap}
              style={{ width: "100%", maxWidth: 560, alignSelf: isWide ? "flex-start" : "center" }}
            >
              {title ? (
                <Box gap={6}>
                  <T k="h1" style={{ fontSize: 42, lineHeight: 47, letterSpacing: -1.1 }}>
                    {title}
                  </T>
                  {sub ? (
                    <T k="body" tone="soft">
                      {sub}
                    </T>
                  ) : null}
                </Box>
              ) : null}
              {children}
              {footer ? (
                <Box gap={8} pt={8}>
                  {footer}
                </Box>
              ) : null}
            </Box>
          </ScrollView>
        </KeepInSight>
        {back ? (
          <View style={{ position: "absolute", left: 40, top: (isWide ? insets.top : 0) + 20 }}>
            <Round icon={isIphone ? "back" : "backArrow"} label="Back" onPress={leave} ground="fill" />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}
