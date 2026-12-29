import { CameraView, useCameraPermissions } from "expo-camera";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet } from "react-native";

export interface Camera {
  /** The address of the picture on this phone. null: it did not work. `quietly`: again and again, to read what is on it. */
  take(quietly?: boolean): Promise<string | null>;
}

/**
 * The picture of the camera, over its whole place, and what lies above it. After a no there is only `blocked`. Android lets an app ask once
 * more: that happens the next time somebody opens this page, and not right after the no.
 */
export function CameraPicture({
  camera,
  light,
  blocked,
  children,
}: {
  readonly camera: Ref<Camera>;
  readonly light: boolean;
  readonly blocked: ReactNode;
  readonly children: ReactNode;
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
  if (permission && !permission.granted && !mayAsk) return blocked;
  return (
    <>
      {permission?.granted ? (
        <CameraView ref={view} style={StyleSheet.absoluteFill} facing="back" enableTorch={light} />
      ) : null}
      {children}
    </>
  );
}
