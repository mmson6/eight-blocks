import { Box } from "@eightblocks/phone/kit/box";
import { T } from "@eightblocks/phone/kit/text";

const COLORS = ["#15171A", "#8E2A40", "#2B7A4B", "#7A5A45", "#35618F", "#5B3A5E", "#9C5834"] as const;
/** Everybody in a list has a color of their own, the same one each time. All of them are dark enough for white letters. */
export const colorAt = (at: number): string => COLORS[at % COLORS.length] ?? COLORS[0];

/** The first letter of somebody on the team, on a round ground. `at`: where they stand in the list. */
export function Face({
  name,
  at,
  size = 40,
}: {
  readonly name: string;
  readonly at: number;
  readonly size?: number;
}) {
  return (
    // The name stands beside it, so nobody has to hear its first letter.
    <Box w={size} h={size} round={size / 2} bg={colorAt(at)} at="center" spread="center" aria-hidden>
      <T w={600} color="#FFFFFF" maxFontSizeMultiplier={1}>
        {(name.trim()[0] ?? "?").toUpperCase()}
      </T>
    </Box>
  );
}
