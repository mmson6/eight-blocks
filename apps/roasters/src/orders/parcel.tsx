import { makeShared } from "@eightblocks/phone/api/shared";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CameraSign, CameraWords } from "@eightblocks/phone/kit/camera-page";
import { useBack } from "@eightblocks/phone/kit/go";
import { useLook } from "@eightblocks/phone/look/look";
import { type Camera, CameraPicture } from "@eightblocks/phone/platform/camera";
import { feel } from "@eightblocks/phone/platform/feel";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { paths } from "../paths";
import { parcelNumber } from "./parcel-number";

/** What the camera has read, for the page that asked for it. */
const read = makeShared<{ readonly order: string; readonly parcel: string }>({ order: "", parcel: "" });
export const useReadParcel = (order: string): string | null => {
  const now = read.useNow();
  return now.order === order && now.parcel ? now.parcel : null;
};

/** The label of a box that goes to a café by mail: its bars say its number, so nobody types twenty-two digits. */
export function ParcelPage() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useLook();
  const isOn = useIsFocused();
  const camera = useRef<Camera>(null);
  const isDone = useRef(false);
  const [light, setLight] = useState(false);
  const [isStrange, setIsStrange] = useState(false);
  const close = useBack(paths.business(number));
  const onCode = (text: string) => {
    const parcel = parcelNumber(text);
    setIsStrange(parcel === null);
    // The camera sees the same bars many times in a second.
    if (!parcel || isDone.current) return;
    isDone.current = true;
    read.set({ order: number, parcel });
    feel.done();
    close();
  };
  return (
    <View style={{ flex: 1, backgroundColor: "#0D0E10" }}>
      <StatusBar style="light" />
      <CameraPicture
        camera={camera}
        on={isOn}
        light={light}
        reads={false}
        codes="code128"
        onCode={onCode}
        blocked={
          <Box flex at="center" spread="center" gap={12} px={24}>
            <CameraWords
              title="The camera is off for this app."
              sub="Turn it on in the settings, or type the number."
            />
            <Button kind="white" narrow onPress={() => void Linking.openSettings()}>
              Open the settings
            </Button>
            <Button kind="onPicture" narrow onPress={close}>
              Type it
            </Button>
          </Box>
        }
      >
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
            style={{
              width: Math.min(440, width - 56),
              height: 150,
              borderRadius: 32,
              borderWidth: 4,
              borderColor: "#FFFFFF",
            }}
          />
          <CameraWords
            title="Hold the bars of the label in the frame."
            sub={
              isStrange
                ? "These are other bars. The right ones stand below “USPS Tracking”."
                : "It reads the number by itself."
            }
          />
        </Box>
      </CameraPicture>
    </View>
  );
}
