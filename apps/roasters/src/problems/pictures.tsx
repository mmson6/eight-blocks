import { AboveAll } from "@eightblocks/phone/kit/above";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { useLook } from "@eightblocks/phone/look/look";
import { isBrowser } from "@eightblocks/phone/look/os";
import { useEffect, useState } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Pictures that somebody sent: the first one large, the others beside each other below. Each opens over the whole screen. */
export function Pictures({
  urls,
  from,
  height,
}: {
  readonly urls: readonly string[];
  /** Whose they are: "Lena". */
  readonly from: string;
  readonly height: number;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [first, ...others] = urls;
  if (!first) return null;
  const one = (url: string, i: number, h: number) => (
    <Press
      key={url}
      label={`Open picture ${i + 1} from ${from}`}
      round={20}
      onPress={() => setOpen(url)}
      style={{ height: h, ...(i === 0 ? { width: "100%" } : { width: h }), overflow: "hidden" }}
    >
      <Photo source={url} alt="" style={{ flex: 1 }} />
    </Press>
  );
  return (
    <View style={{ gap: 10 }}>
      {one(first, 0, height)}
      {others.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {others.map((url, i) => one(url, i + 1, 76))}
        </View>
      ) : null}
      {open ? <Large url={open} from={from} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

function Large({
  url,
  from,
  onClose,
}: {
  readonly url: string;
  readonly from: string;
  readonly onClose: () => void;
}) {
  const { width, height } = useLook();
  const { top } = useSafeAreaInsets();
  // The back button of Android closes the picture, and not the page below it.
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => listener.remove();
  }, [onClose]);
  return (
    <AboveAll isModal>
      <View
        role="dialog"
        aria-label={`A picture from ${from}`}
        aria-modal
        style={{
          position: isBrowser ? ("fixed" as "absolute") : "absolute",
          inset: 0,
          zIndex: 100,
          backgroundColor: "#0B0B0D",
        }}
      >
        <ScrollView
          maximumZoomScale={5}
          minimumZoomScale={1}
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ width, height, justifyContent: "center" }}
        >
          <Photo
            source={url}
            alt={`From ${from}`}
            contentFit="contain"
            style={{ width, height: height * 0.9 }}
          />
        </ScrollView>
        <View style={{ position: "absolute", top: top + 8, left: 16 }}>
          <Round icon="close" label="Close the picture" onPress={onClose} ground="glass" />
        </View>
      </View>
    </AboveAll>
  );
}
