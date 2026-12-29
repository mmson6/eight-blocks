import { Box } from "@eightblocks/phone/kit/box";
import { CameraPage, CameraSign, CameraWords } from "@eightblocks/phone/kit/camera-page";
import { useBack } from "@eightblocks/phone/kit/go";
import { Press } from "@eightblocks/phone/kit/press";
import type { Camera } from "@eightblocks/phone/platform/camera";
import { feel } from "@eightblocks/phone/platform/feel";
import { choosePhotos } from "@eightblocks/phone/platform/photo";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { paths } from "../paths";
import { addPhoto } from "./photos";

const WHITE = "#FFFFFF";

/** The label and the roast date, or whatever is wrong (App 5.24). */
export function CameraScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const back = useBack(paths.problem(number));
  const camera = useRef<Camera>(null);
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
    <CameraPage
      camera={camera}
      frame={{ side: 62, top: 150, height: 360 }}
      onClose={back}
      onChoose={() => void choose()}
    >
      <CameraWords title="Put the label and roast date in the frame" />
      <Box row spread="between">
        <CameraSign icon="photo" label="Choose a photo" onPress={() => void choose()} />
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
    </CameraPage>
  );
}
