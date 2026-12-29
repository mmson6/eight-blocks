import { CameraView, useCameraPermissions } from "expo-camera";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet } from "react-native";

export interface Camera {
  /** The address of the picture on this phone. null: it did not work. */
  take(): Promise<string | null>;
}

/**
 * The picture of the camera, over its whole place, and what lies above it. After a no there is only `blocked`. Android lets an app ask once
 * more: that happens the next time somebody opens this page, and not right after the no.
 */
export function CameraPicture({
  camera,
  on,
  light,
  reads,
  blocked,
  children,
}: {
  readonly camera: Ref<Camera>;
  readonly on: boolean;
  readonly light: boolean;
  /** It takes one picture after the other, to read what is on it. So nothing clicks or blinks, and a small one is enough. */
  readonly reads: boolean;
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
    take: async () => {
      const taken = await view.current
        ?.takePictureAsync({ quality: reads ? 0.6 : 0.9, shutterSound: !reads })
        .catch(() => undefined);
      return taken?.uri ?? null;
    },
  }));
  if (permission && !permission.granted && !mayAsk) return blocked;
  return (
    <>
      {permission?.granted && on ? (
        <CameraView
          ref={view}
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={light}
          animateShutter={!reads}
          {...(reads ? { pictureSize: "1920x1080" } : {})}
        />
      ) : null}
      {children}
    </>
  );
}
