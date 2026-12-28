import { useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { useBack } from "../kit/go";
import { Icon, type IconName } from "../kit/icon";
import { Press } from "../kit/press";
import { T } from "../kit/text";
import { isBrowser } from "../look/os";
import { paths } from "../paths";
import { type Camera, CameraPicture } from "../platform/camera";
import { feel } from "../platform/feel";
import { choosePhotos } from "../platform/photo";
import { addPhoto } from "./photos";

const WHITE = "#FFFFFF";

/** The label and the roast date, or whatever is wrong (App 5.24). */
export function CameraScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.problem(number));
  const camera = useRef<Camera>(null);
  const [light, setLight] = useState(false);
  const [busy, setBusy] = useState(false);
  const add = (uris: readonly string[]) => {
    if (uris.length === 0) return;
    feel.done();
    for (const uri of uris) void addPhoto(number, uri);
    back();
  };
  const take = async () => {
    setBusy(true);
    const uri = await camera.current?.take();
    setBusy(false);
    if (uri) add([uri]);
    else feel.no();
  };
  const choose = async () => add(await choosePhotos(3));
  return (
    <View style={{ flex: 1, backgroundColor: "#0C0D0F" }}>
      <StatusBar style="light" />
      <CameraPicture camera={camera} light={light} blocked={<Blocked onChoose={() => void choose()} />} />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 62,
          right: 62,
          top: insets.top + 150,
          height: 360,
          maxHeight: "44%",
          borderRadius: 26,
          borderWidth: 3,
          borderColor: WHITE,
        }}
      />
      <Box row spread="between" px={16} style={{ paddingTop: insets.top + 2 }}>
        <Dark icon="close" label="Close" onPress={back} />
        <Dark icon="bolt" label={light ? "Light off" : "Light"} on={light} onPress={() => setLight(!light)} />
      </Box>
      <Box flex spread="end" gap={28} px={24} style={{ paddingBottom: insets.bottom + 26 }}>
        <T k="row" w={600} color={WHITE} center>
          Put the label and roast date in the frame
        </T>
        <Box row spread="between">
          <Dark icon="photo" label="Choose a photo" onPress={() => void choose()} />
          <Press
            label="Take the photo"
            busy={busy}
            onPress={() => void take()}
            round={43}
            style={{
              width: 86,
              height: 86,
              borderWidth: 4,
              borderColor: WHITE,
              padding: 4,
              opacity: busy ? 0.6 : 1,
            }}
          >
            <View style={{ flex: 1, borderRadius: 39, backgroundColor: WHITE }} />
          </Press>
          <Box w={48} />
        </Box>
      </Box>
    </View>
  );
}

function Dark({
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
      <Icon name={icon} size={24} color={on ? "#15171A" : WHITE} stroke={2} />
    </Press>
  );
}

/** Somebody said no to the camera. A photo from the phone does as well. */
function Blocked({ onChoose }: { readonly onChoose: () => void }) {
  return (
    <Box at="center" spread="center" gap={14} px={32} style={{ position: "absolute", inset: 0 }}>
      <T k="card" color={WHITE} center>
        The camera is off for Eight Blocks.
      </T>
      <T color="#D6D6D9" center>
        Turn it on in the settings of your phone, or choose a photo that you have.
      </T>
      <Box gap={8} style={{ alignSelf: "stretch" }}>
        <Button kind="white" onPress={onChoose}>
          Choose a photo
        </Button>
        {isBrowser ? null : (
          <Button kind="plain" onPress={() => void Linking.openSettings()}>
            Open the settings
          </Button>
        )}
      </Box>
    </Box>
  );
}
