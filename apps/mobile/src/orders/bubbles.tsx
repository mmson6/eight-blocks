import type { Talk } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { View } from "react-native";

/** Lines of a conversation: theirs at the right in blue, ours and the roaster's at the left (App 8.4). */
export function Bubbles({ talk: t }: { readonly talk: Talk }) {
  const { c } = useLook();
  return (
    <Box gap={18} role="list" accessibilityLabel="Conversation">
      {t.lines.map((l, i) => {
        const isMine = l.author === "customer";
        const isToday = w.dayAt(l.at, t.timeZone) === t.today;
        const when = isToday ? w.time(l.at, t.timeZone) : w.dayAndTime(l.at, t.timeZone, t.today);
        const who = isMine ? "You" : l.author === "roastery" ? (t.shop ?? "The roaster") : "Eight Blocks";
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines only come at the end
          <Box key={i} gap={4} at={isMine ? "end" : "start"} role="listitem" accessible>
            <View
              style={{
                maxWidth: "84%",
                borderRadius: 24,
                paddingVertical: 12,
                paddingHorizontal: 16,
                backgroundColor: isMine ? c.blue : c.card,
              }}
            >
              <T k="body" color={isMine ? c.onBlue : c.ink} selectable>
                {w.talkLine(l.body, t.shop ? w.shortShop(t.shop) : "the roaster")}
              </T>
            </View>
            <T k="tiny" tone="soft">
              {`${who}, ${when}`}
            </T>
          </Box>
        );
      })}
    </Box>
  );
}
