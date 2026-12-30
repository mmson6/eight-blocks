import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CameraSign, CameraWords } from "@eightblocks/phone/kit/camera-page";
import { useBack, useGoInstead } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { type Camera, CameraPicture } from "@eightblocks/phone/platform/camera";
import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Linking, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClockLine } from "../kit/clock-line";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { tabletCode } from "../settings/tablet-code";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { CodeKeys, NoCode, useCode } from "./code";

/** "https://eightblocks.market/orders/EB-1042?code=4071", from the phone of a customer. null: that is another code. */
export function readCode(text: string): { readonly number: string; readonly code: string } | null {
  const found = /\/orders\/([A-Z]{2}-\d+)\/?\?(?:[^#]*&)?code=(\w{4,8})/i.exec(text);
  return found?.[1] && found[2] ? { number: found[1].toUpperCase(), code: found[2].toUpperCase() } : null;
}

const AGAIN = 2500;
/** Hears each code that the camera sees, and takes the first one that is ours. */
function useSeenCode() {
  const { look, busy, wrong } = useCode();
  const { leads } = useShop();
  const [strange, setStrange] = useState<string | null>(null);
  const last = useRef({ text: "", at: 0 });
  const onCode = useCallback(
    (text: string) => {
      // It sees the same one many times in a second.
      if (busy || (last.current.text === text && Date.now() - last.current.at < AGAIN)) return;
      last.current = { text, at: Date.now() };
      const ours = readCode(text);
      setStrange(
        ours
          ? null
          : tabletCode(text)
            ? // Anybody at the counter can hold out such a code. So it lets nobody in from here (rule 86).
              `That is the code of a new tablet. ${leads ? "It belongs under “Add a tablet for the shop”, behind your picture." : "The owner lets it in."}`
            : "That is another code. Theirs is in our app, or in our email.",
      );
      if (ours) void look(ours.code, ours.number);
    },
    [look, busy, leads],
  );
  return {
    onCode,
    says: wrong ?? strange,
  };
}

/** Hold the code in the frame, and the order opens by itself (3.3). A tablet on a counter looks at whoever stands in front of it. */
export function ScanPage() {
  return useShape() === "phone" ? <OnPhone /> : <OnTablet />;
}

/** On a tablet the numbers stand beside it already. */
function Off() {
  return (
    <Box flex at="center" spread="center" gap={12} px={24}>
      <CameraWords
        title="The camera is off for this app."
        sub="Turn it on in the settings, or type the four numbers."
      />
      <Button kind="white" narrow onPress={() => void Linking.openSettings()}>
        Open the settings
      </Button>
    </Box>
  );
}
/** On a phone the numbers come at once, and say why (rule 75). */
function TypesInstead({ why }: { readonly why: "off" | "beside" }) {
  const instead = useGoInstead();
  useEffect(() => instead(paths.codeBecause(why)), [instead, why]);
  return null;
}

/** Before iPadOS 26 an iPad gives no app its camera that stands beside another one. */
const KEEPS_ITS_CAMERA =
  Platform.OS === "ios" && Platform.isPad && Number.parseInt(String(Platform.Version), 10) < 26;

function OnPhone() {
  const insets = useSafeAreaInsets();
  const { width, height } = useLook();
  const isOn = useIsFocused();
  const camera = useRef<Camera>(null);
  const [light, setLight] = useState(false);
  const close = useBack(paths.orders);
  const { onCode, says } = useSeenCode();
  const side = Math.min(270, width * 0.66, height * 0.34);
  if (KEEPS_ITS_CAMERA && width < Dimensions.get("screen").width - 1) return <TypesInstead why="beside" />;
  return (
    <View style={{ flex: 1, backgroundColor: "#0D0E10" }}>
      <StatusBar style="light" />
      <CameraPicture
        camera={camera}
        on={isOn}
        light={light}
        reads={false}
        onCode={onCode}
        blocked={<TypesInstead why="off" />}
      >
        {/* Whatever the camera sees, the words over it can be read. */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: "rgba(13,14,16,0.45)",
          }}
        />
        <Box row spread="between" px={16} style={{ paddingTop: insets.top + 4 }}>
          <CameraSign icon="close" label="Close" onPress={close} />
          <CameraSign
            icon="light"
            label={light ? "Light off" : "Light"}
            on={light}
            onPress={() => setLight(!light)}
          />
        </Box>
        <Box flex at="center" spread="center" gap={22} px={20}>
          <View
            style={{ width: side, height: side, borderRadius: 44, borderWidth: 4, borderColor: "#FFFFFF" }}
          />
          <CameraWords
            title="Hold the customer’s code in the frame."
            sub={says ?? "It opens the order by itself."}
          />
        </Box>
        <Box gap={6} px={16} style={{ paddingBottom: insets.bottom + 16 }}>
          <Button kind="onPicture" to={paths.code}>
            Type the four numbers
          </Button>
          <Button kind="onPicture" to={paths.find}>
            Find a name
          </Button>
        </Box>
      </CameraPicture>
    </View>
  );
}

function OnTablet() {
  const insets = useSafeAreaInsets();
  const { c, dark, height } = useLook();
  const shape = useShape();
  const isOn = useIsFocused();
  const camera = useRef<Camera>(null);
  const close = useBack(paths.orders);
  const { onCode, says } = useSeenCode();
  const isWide = shape === "wide";
  const isShops = useTablet() !== null;
  const side = Math.min(330, height * 0.36);
  return (
    <View style={{ flex: 1, flexDirection: isWide ? "row" : "column", backgroundColor: "#0D0E10" }}>
      <StatusBar style={isWide && !dark ? "dark" : "light"} />
      <View style={{ flex: isWide ? 1 : 0.8 }}>
        <CameraPicture
          camera={camera}
          on={isOn}
          light={false}
          reads={false}
          // A tablet that belongs to the shop stands on the counter, and its own camera looks at the customer.
          facing={isShops ? "front" : "back"}
          onCode={onCode}
          blocked={<Off />}
        >
          <Box flex at="center" spread="center" gap={20} px={28}>
            {isShops ? <Icon name="up" size={40} color="#FFFFFF" stroke={2.4} /> : null}
            <View
              style={{ width: side, height: side, borderRadius: 52, borderWidth: 4, borderColor: "#FFFFFF" }}
            />
            <CameraWords
              title={
                isShops
                  ? "Hold their phone in front of the tablet."
                  : "Hold the customer’s code in the frame."
              }
              sub={says ?? (isShops ? "The arrow points at its camera." : "It opens the order by itself.")}
            />
          </Box>
        </CameraPicture>
        <View style={{ position: "absolute", left: 20, top: insets.top + 14 }}>
          <CameraSign icon="close" label="Close" onPress={close} />
        </View>
        {isWide ? <ClockLine ground="#0D0E10" /> : null}
      </View>
      <View
        style={{
          backgroundColor: c.page,
          // See `share` in kit/box.tsx: a tablet is turned.
          ...(isWide ? { width: 440 } : { width: "100%", height: 0, flexGrow: 1 }),
        }}
      >
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            flexGrow: 1,
            gap: 14,
            paddingHorizontal: 32,
            paddingTop: (isWide ? insets.top : 0) + 28,
            paddingBottom: Math.max(insets.bottom, 18) + 14,
          }}
        >
          <T k="h1">Or type it.</T>
          <T k="body" tone="soft">
            Four numbers, from their phone or email.
          </T>
          <View style={{ width: "100%", maxWidth: 440, alignSelf: "center" }}>
            <CodeKeys h={isWide ? Math.min(82, height * 0.088) : 72} />
          </View>
          <View style={{ flexGrow: 1 }} />
          <NoCode />
        </ScrollView>
      </View>
    </View>
  );
}
