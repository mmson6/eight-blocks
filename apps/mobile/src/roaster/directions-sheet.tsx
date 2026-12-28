import { getRoaster } from "@eightblocks/contracts";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";
import { useAsk } from "../api/query";
import { Box } from "../kit/box";
import { useBack } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { isIphone } from "../look/os";
import { useHere } from "../me/visitor";
import { addressOf, openText, walkText } from "./words";

/** The way there (App 3.14). The maps on the phone know it better than we do. */
export function DirectionsSheet() {
  const { shop = "" } = useLocalSearchParams<{ shop: string }>();
  const here = useHere();
  const back = useBack();
  const page = useAsk(
    getRoaster,
    { params: { shop }, query: here?.near ? { near: here.near } : {} },
    { keep: true, fresh: 600 },
  );
  return (
    <Sheet title="Directions">
      <Loaded of={page}>
        {(r) => {
          const address = addressOf(r);
          const to = encodeURIComponent(`${r.name}, ${address}`);
          const isWalk = r.miles !== null && r.miles <= 2;
          const lines = [r.street, openText(r)].filter(Boolean);
          return (
            <Box gap={18}>
              <Box gap={2}>
                <T k="h2">{r.miles === null ? r.name : walkText(r.miles)}</T>
                <T tone="soft">{lines.join(". ")}</T>
              </Box>
              <Rows>
                {isIphone ? (
                  <Row
                    icon="arrow"
                    title="Open in Apple Maps"
                    onPress={() =>
                      void Linking.openURL(`https://maps.apple.com/?daddr=${to}&dirflg=${isWalk ? "w" : "d"}`)
                    }
                  />
                ) : null}
                <Row
                  icon="arrow"
                  sign="green"
                  title="Open in Google Maps"
                  onPress={() =>
                    void Linking.openURL(
                      `https://www.google.com/maps/dir/?api=1&destination=${to}&travelmode=${isWalk ? "walking" : "driving"}`,
                    )
                  }
                />
                <Row
                  icon="pin"
                  sign="brown"
                  title="Copy the address"
                  onPress={() => {
                    void Clipboard.setStringAsync(address);
                    back();
                    say("Copied");
                  }}
                />
              </Rows>
            </Box>
          );
        }}
      </Loaded>
    </Sheet>
  );
}
