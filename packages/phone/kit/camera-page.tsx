import { usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, type Ref, useState } from "react";
import { Linking, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isBrowser } from "../look/os";
import { type Camera, CameraPicture } from "../platform/camera";
import { Box } from "./box";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";
import { usePages } from "./pages";
import { Press } from "./press";
import { On, T } from "./text";

const WHITE = "#FFFFFF";
const INK = "#15171A";

/** The picture of the camera over the whole screen, a frame, and what stands at the bottom (App 5.24, 6.6). It is dark by day, too. */
export function CameraPage({
  camera,
  reads = false,
  frame,
  onClose,
  onChoose,
  orElse,
  children,
}: {
  readonly camera: Ref<Camera>;
  /** Nobody presses a button: it looks until it has read something. */
  readonly reads?: boolean;
  readonly frame: { readonly side: number; readonly top: number; readonly height: number };
  readonly onClose: () => void;
  /** A photo that is on the phone already: also for whoever does not let us use the camera. */
  readonly onChoose: () => void;
  /** What needs no picture at all. */
  readonly orElse?: { readonly name: string; readonly run: () => void };
  readonly children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [light, setLight] = useState(false);
  // Below another page the camera is off, and so is the green dot of the phone. Behind a sheet it is still seen.
  const place = usePathname();
  const [mine] = useState(place);
  const { isSheet } = usePages();
  const isSeen = place === mine || isSheet(place);
  const top = { paddingTop: insets.top + 2 };
  const close = <CameraSign icon="close" label="Close" onPress={onClose} />;
  return (
    <View style={{ flex: 1, backgroundColor: "#0C0D0F" }}>
      <StatusBar style="light" />
      <CameraPicture
        camera={camera}
        on={isSeen}
        light={light}
        reads={reads}
        blocked={
          <>
            <Box px={16} at="start" style={top}>
              {close}
            </Box>
            <Blocked onChoose={onChoose} orElse={orElse} />
          </>
        }
      >
        <Box row spread="between" px={16} style={top}>
          {close}
          <CameraSign
            icon="bolt"
            label={light ? "Light off" : "Light"}
            on={light}
            onPress={() => setLight(!light)}
          />
        </Box>
        {/* As high as it may be, and on a small phone as high as the words below it leave room. */}
        <View
          pointerEvents="none"
          style={{
            flex: 1,
            paddingTop: Math.min(frame.top - 50, height * 0.08),
            paddingBottom: 24,
            paddingHorizontal: frame.side,
          }}
        >
          <View
            style={{ flex: 1, maxHeight: frame.height, borderRadius: 28, borderWidth: 3, borderColor: WHITE }}
          />
        </View>
        <Box gap={28} px={20} style={{ paddingBottom: insets.bottom + 22 }}>
          {children}
        </Box>
      </CameraPicture>
    </View>
  );
}

export function CameraSign({
  icon,
  label,
  on,
  onPress,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly on?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Press
      label={label}
      on={on}
      onPress={onPress}
      round={24}
      style={{
        width: 48,
        height: 48,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: on ? WHITE : "rgba(0,0,0,0.45)",
      }}
    >
      <Icon name={icon} size={24} color={on ? INK : WHITE} stroke={2} />
    </Press>
  );
}

/** What to point it at. */
export function CameraWords({ title, sub }: { readonly title: string; readonly sub?: string }) {
  return (
    <Box gap={4}>
      <T k="card" color={WHITE} center accessibilityRole="header">
        {title}
      </T>
      {sub ? (
        <T color={WHITE} center accessibilityLiveRegion="polite">
          {sub}
        </T>
      ) : null}
    </Box>
  );
}

/** Somebody said no to the camera. A photo from the phone does as well. */
function Blocked({
  onChoose,
  orElse,
}: {
  readonly onChoose: () => void;
  readonly orElse: { readonly name: string; readonly run: () => void } | undefined;
}) {
  return (
    <On field={{ field: "#0C0D0F", ink: WHITE, soft: "#D6D6D9" }}>
      <Box flex spread="center" at="center" gap={14} px={32}>
        <T k="card" center accessibilityRole="header">
          The camera is off for Eight Blocks.
        </T>
        <T tone="soft" center>
          Turn it on in the settings of your phone, or choose a photo that you have.
        </T>
        <Box gap={10} pt={8} style={{ width: "100%", maxWidth: 360 }}>
          <Button kind="white" onPress={onChoose}>
            Choose a photo
          </Button>
          {orElse ? (
            <Button kind="white" onPress={orElse.run}>
              {orElse.name}
            </Button>
          ) : null}
          {isBrowser ? null : (
            <Button kind="plain" onPress={() => void Linking.openSettings()}>
              Open the settings
            </Button>
          )}
        </Box>
      </Box>
    </On>
  );
}
