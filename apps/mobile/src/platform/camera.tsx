import { CameraView, useCameraPermissions } from "expo-camera";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet } from "react-native";

export interface Camera {
  /** The address of the picture on this phone. null: it did not work. `quietly`: again and again, to read what is on it. */
  take(quietly?: boolean): Promise<string | null>;
}

/**
 * The picture of the camera, over its whole place. `blocked` stands there after a no. Android lets an app ask once more: that happens the
 * next time somebody opens this page, and not right after the no.
 */
export function CameraPicture({
  camera,
  light,
  blocked,
}: {
  readonly camera: Ref<Camera>;
  readonly light: boolean;
  readonly blocked: ReactNode;
}) {
  const [permission, askForIt] = useCameraPermissions();
  const view = useRef<CameraView>(null);
  const [hasAsked, setHasAsked] = useState(false);
  const mayAsk = permission?.canAskAgain === true && !permission.granted && !hasAsked;
  useEffect(() => {
    if (!mayAsk) return;
    const asked = () => setHasAsked(true);
    askForIt().then(asked, asked);
  }, [mayAsk, askForIt]);
  useImperativeHandle(camera, () => ({
    take: async (quietly = false) => {
      const taken = await view.current
        ?.takePictureAsync(quietly ? { quality: 0.6, shutterSound: false } : { quality: 0.9 })
        .catch(() => undefined);
      return taken?.uri ?? null;
    },
  }));
  if (!permission || mayAsk) return null;
  if (!permission.granted) return blocked;
  return <CameraView ref={view} style={StyleSheet.absoluteFill} facing="back" enableTorch={light} />;
}
