import { CameraView, useCameraPermissions } from "expo-camera";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { isBrowser } from "../look/os";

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
  onCode,
  codes = "qr",
  facing = "back",
  blocked,
  children,
}: {
  readonly camera: Ref<Camera>;
  readonly on: boolean;
  readonly light: boolean;
  /** It takes one picture after the other, to read what is on it. So nothing clicks or blinks, and a small one is enough. */
  readonly reads: boolean;
  /** Hears what stands in a square code, again and again as long as it sees one. */
  readonly onCode?: (text: string) => void;
  /** "code128": the bars on the label of a parcel. */
  readonly codes?: "qr" | "code128";
  /** "front": a tablet on a counter, and somebody holds their phone in front of it. */
  readonly facing?: "back" | "front";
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
  // A browser under test has no such eyes. There a code comes as an event.
  useEffect(() => {
    if (!isBrowser || !onCode) return;
    const hear = (e: Event) => onCode(String((e as CustomEvent).detail));
    window.addEventListener("code", hear);
    return () => window.removeEventListener("code", hear);
  }, [onCode]);
  if (permission && !permission.granted && !mayAsk) return blocked;
  return (
    <>
      {permission?.granted && on ? (
        <CameraView
          ref={view}
          style={StyleSheet.absoluteFill}
          facing={facing}
          enableTorch={light}
          animateShutter={!reads}
          {...(reads ? { pictureSize: "1920x1080" } : {})}
          {...(onCode && !isBrowser
            ? {
                barcodeScannerSettings: { barcodeTypes: [codes] },
                onBarcodeScanned: ({ data }: { readonly data: string }) => onCode(data),
              }
            : {})}
        />
      ) : null}
      {children}
    </>
  );
}
