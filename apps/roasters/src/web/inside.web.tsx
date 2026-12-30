import { T } from "@eightblocks/phone/kit/text";
import { useEffect, useImperativeHandle } from "react";
import { View } from "react-native";
import type { InsideProps } from "./inside.types";

/** The version in a browser is for tests: there no page of ours may stand inside of another one, so it only says which one it would be. */
export function Inside({ url, onMove, page }: InsideProps) {
  useImperativeHandle(page, () => ({ back: () => undefined, again: () => undefined }));
  useEffect(() => onMove({ url, canGoBack: false }), [url, onMove]);
  return (
    <View style={{ flex: 1, padding: 24 }} testID="inside">
      <T k="body" tone="soft">
        {`On a phone the page stands here: ${new URL(url).pathname.replace(/\/open\/.*/, "/open/…")}`}
      </T>
    </View>
  );
}
