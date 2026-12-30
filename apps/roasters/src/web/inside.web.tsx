import { T } from "@eightblocks/phone/kit/text";
import { useEffect, useImperativeHandle } from "react";
import { View } from "react-native";
import { isFile } from "./files";
import type { InsideProps } from "./inside.types";

/** The version in a browser is for tests: there no page of ours may stand inside of another one, so it only says which one it would be. */
export function Inside({ url, onMove, onOther, onFile, page }: InsideProps) {
  useImperativeHandle(page, () => ({ back: () => undefined, again: () => undefined }));
  useEffect(() => onMove({ url, canGoBack: false }), [url, onMove]);
  // Somebody presses a link in it.
  useEffect(() => {
    const hear = (e: Event) => {
      const to = String((e as CustomEvent).detail);
      if (new URL(to).host !== new URL(url).host) onOther(to);
      else if (isFile(to)) onFile(to);
    };
    window.addEventListener("link", hear);
    return () => window.removeEventListener("link", hear);
  }, [url, onOther, onFile]);
  return (
    <View style={{ flex: 1, padding: 24 }} testID="inside">
      <T k="body" tone="soft">
        {`On a phone the page stands here: ${new URL(url).pathname.replace(/\/open\/.*/, "/open/…")}`}
      </T>
    </View>
  );
}
