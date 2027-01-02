import { Box } from "@eightblocks/phone/kit/box";
import { Cup } from "@eightblocks/phone/kit/logo";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { View } from "react-native";

const WALL = "linear-gradient(160deg, #3B6289 0%, #6D5F57 58%, #4A2A20 100%)";
const [INK, PAPER, LINE] = ["#17191C", "rgba(255,255,255,0.86)", "rgba(0,0,0,0.12)"];

/** Our cup on white, as it stands on the screen of a phone. */
const Sign = ({ size = 46 }: { readonly size?: number }) => (
  <View
    style={{
      width: size,
      height: size,
      borderRadius: byOs(size * 0.24, size / 2),
      backgroundColor: "#FFFFFF",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    <Cup width={size * 0.62} />
  </View>
);

/** What somebody will see on their own phone, so that they look for the right thing. */
export function NoticePicture({
  title,
  text,
  buttons,
}: {
  readonly title: string;
  readonly text: string;
  readonly buttons: readonly string[];
}) {
  return (
    <View
      accessible
      role="img"
      aria-label={`A notice on your phone: “${title}” ${text}`}
      style={{
        borderRadius: byOs(28, 24),
        padding: 20,
        gap: 10,
        backgroundColor: "#4A4A4C",
        backgroundImage: WALL,
      }}
    >
      <Box row gap={12} p={13} bg={PAPER} round={byOs(24, 26)}>
        <Sign />
        <Box flex>
          <T k="small" w={600} color={INK}>
            {title}
          </T>
          <T k="small" color={INK}>
            {text}
          </T>
        </Box>
      </Box>
      <Box bg={PAPER} round={byOs(22, 20)} style={{ width: "56%", minWidth: 190 }}>
        {buttons.map((name, i) => (
          <Box key={name} px={18} py={12} style={i > 0 ? { borderTopWidth: 1, borderColor: LINE } : {}}>
            <T k="small" color={INK}>
              {name}
            </T>
          </Box>
        ))}
      </Box>
    </View>
  );
}
