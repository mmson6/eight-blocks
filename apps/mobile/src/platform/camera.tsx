import { CameraView, useCameraPermissions } from "expo-camera";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef } from "react";
import { StyleSheet } from "react-native";

export interface Camera {
  /** The address of the picture on this phone. null: it did not work. `quietly`: again and again, to read what is on it. */
  take(quietly?: boolean): Promise<string | null>;
}

/** The picture of the camera, over its whole place. `blocked`: somebody said no, and only the settings of the phone can change that. */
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
  const mayAsk = permission?.canAskAgain === true && !permission.granted;
  useEffect(() => {
    if (mayAsk) void askForIt();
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
