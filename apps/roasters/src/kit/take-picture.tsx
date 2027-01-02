import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CameraSign, CameraWords } from "@eightblocks/phone/kit/camera-page";
import { useBack } from "@eightblocks/phone/kit/go";
import { Press } from "@eightblocks/phone/kit/press";
import { Signs } from "@eightblocks/phone/kit/signs";
import { On, T } from "@eightblocks/phone/kit/text";
import { type Camera, CameraPicture } from "@eightblocks/phone/platform/camera";
import { feel } from "@eightblocks/phone/platform/feel";
import { choosePhotos } from "@eightblocks/phone/platform/photo";
import { type Href, useIsFocused } from "expo-router";
import { type ReactNode, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShape } from "./shape";

const ON_BLACK = { field: "#15171A", ink: "#FFFFFF", soft: "#D6D6D9" } as const;

/**
 * One picture of a paper: the label of a bag, a receipt (5.5, 6.7). On a tablet that lies the words and the buttons stand beside the picture,
 * under the thumb of the hand that holds it.
 */
export function TakePicture({
  title,
  sub,
  isReading,
  frame,
  home,
  onTaken,
  orElse,
  type,
}: {
  readonly title: string;
  readonly sub: string;
  /** The last one is on its way. */
  readonly isReading: boolean;
  /** An edge around what has to be in it. */
  readonly frame?: ReactNode;
  readonly home: Href;
  readonly onTaken: (uri: string) => Promise<void>;
  /** For whoever does not let us use the camera. */
  readonly orElse: string;
  readonly type: { readonly to: Href } | { readonly onPress: () => void };
}) {
  const insets = useSafeAreaInsets();
  const isWide = useShape() === "wide";
  const isOn = useIsFocused();
  const camera = useRef<Camera>(null);
  const close = useBack(home);
  const [light, setLight] = useState(false);
  /** From the tap until it is sent. A slow camera invites a second tap, and that would be a second receipt. */
  const isTaking = useRef(false);
  const take = async (picture: () => Promise<string | null | undefined> | undefined) => {
    if (isTaking.current || isReading) return;
    isTaking.current = true;
    try {
      const uri = await picture();
      if (uri) await onTaken(uri);
    } finally {
      isTaking.current = false;
    }
  };
  const shoot = () => {
    feel.tick();
    void take(() => camera.current?.take());
  };
  const shutter = (
    <Press
      label="Take the picture"
      off={isReading}
      onPress={shoot}
      round={isWide ? 52 : 44}
      style={{
        width: isWide ? 104 : 84,
        height: isWide ? 104 : 84,
        alignSelf: "center",
        borderRadius: isWide ? 52 : 42,
        borderWidth: 5,
        borderColor: "#FFFFFF",
        padding: 5,
        opacity: isReading ? 0.4 : 1,
      }}
    >
      <View style={{ flex: 1, borderRadius: 60, backgroundColor: "#FFFFFF" }} />
    </Press>
  );
  const others = (
    <>
      <Button
        kind="pale"
        icon="photo"
        flex={!isWide}
        off={isReading}
        onPress={() => void take(() => choosePhotos(1).then(([uri]) => uri))}
      >
        Your pictures
      </Button>
      <Button kind="pale" icon="pen" flex={!isWide} off={isReading} {...type}>
        Type it
      </Button>
    </>
  );
  return (
    <View style={{ flex: 1, flexDirection: isWide ? "row" : "column", backgroundColor: ON_BLACK.field }}>
      <Signs white />
      <View style={{ flex: 1 }}>
        <CameraPicture
          camera={camera}
          on={isOn && !isReading}
          light={light}
          reads={false}
          blocked={
            <Box flex at="center" spread="center" gap={12} px={28}>
              <CameraWords title="The camera is off for Eight Blocks." sub={orElse} />
              <Button kind="white" narrow onPress={() => void Linking.openSettings()}>
                Open the settings
              </Button>
            </Box>
          }
        >
          {frame ?? <View />}
        </CameraPicture>
        <Box
          row
          spread="between"
          px={16}
          style={{ position: "absolute", left: 0, right: 0, top: insets.top + 6 }}
        >
          <CameraSign icon="close" label="Close" onPress={close} />
          <CameraSign
            icon="light"
            label={light ? "Light off" : "Light"}
            on={light}
            onPress={() => setLight(!light)}
          />
        </Box>
      </View>
      <On field={ON_BLACK}>
        <Box
          gap={22}
          px={24}
          spread="between"
          style={{
            width: isWide ? 380 : "100%",
            paddingTop: isWide ? insets.top + 60 : 20,
            paddingBottom: Math.max(insets.bottom, 14) + 14,
          }}
        >
          {isWide ? (
            <Box gap={8}>
              <T k="h1" accessibilityRole="header">
                {title}
              </T>
              <T k="body" tone="soft" accessibilityLiveRegion="polite">
                {sub}
              </T>
            </Box>
          ) : (
            <CameraWords title={title} sub={sub} />
          )}
          {shutter}
          <Box row={!isWide} gap={10} style={{ alignSelf: "center", width: "100%", maxWidth: 460 }}>
            {others}
          </Box>
        </Box>
      </On>
    </View>
  );
}
