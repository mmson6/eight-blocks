import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Badge, type Shade, Tick } from "./parts";

export interface PersonBadge {
  readonly says: string;
  readonly shade?: Shade;
  readonly icon?: "pin" | "gift" | "clock" | "warning";
}

/** A name is large already and stays in one line. The longer it is, the less it grows with the letters of the phone. */
export const growthOf = (name: string): number => Math.max(1, Math.min(1.6, 17 / name.length));

/**
 * Somebody and what is theirs, as it stands on the sticker of their bag: the name is the largest thing, and the edge has the color of the
 * coffee. So whoever looks from the screen to the shelf looks for the same picture.
 */
export function PersonCard({
  name,
  lines,
  colors,
  badge,
  onPress,
  to,
  end,
  on = false,
  ticked,
  quiet = false,
  size = 25,
  label,
}: {
  readonly name: string;
  readonly lines: readonly string[];
  /** Of each coffee in it. None: nobody has said which color it has. */
  readonly colors: readonly string[];
  readonly badge?: PersonBadge | null | undefined;
  readonly onPress?: (() => void) | undefined;
  readonly to?: Href | undefined;
  /** At the end, in the place of the arrow. null: nothing. */
  readonly end?: ReactNode;
  /** The chosen one, beside which its page stands. Or whoever stands at the counter. */
  readonly on?: boolean;
  /** A tick at the end, and the whole card turns it. */
  readonly ticked?: boolean | undefined;
  /** It is done, or not theirs any more. */
  readonly quiet?: boolean;
  readonly size?: number;
  readonly label?: string;
}) {
  const { c } = useLook();
  const round = byOs(20, 18);
  const inside = (
    <Box
      row
      gap={12}
      style={{
        paddingVertical: 12,
        paddingLeft: 28,
        paddingRight: 14,
        minHeight: 68,
      }}
    >
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 12 }}>
        {colors.length === 0 ? <View style={{ flex: 1, backgroundColor: c.faint }} /> : null}
        {[...colors.entries()].map(([at, color]) => (
          <View key={at} style={{ flex: 1, backgroundColor: fieldOf(color).field }} />
        ))}
      </View>
      <Box flex gap={2}>
        <Box row gap={8} wrap style={{ rowGap: 2 }}>
          <T
            w={700}
            tone={quiet ? "soft" : "ink"}
            maxFontSizeMultiplier={growthOf(name)}
            style={{
              fontSize: size,
              lineHeight: Math.round(size * 1.18),
              letterSpacing: -size * 0.02,
              flexShrink: 1,
            }}
          >
            {name}
          </T>
          {badge ? (
            <Badge isBeside shade={badge.shade ?? "blue"} icon={badge.icon}>
              {badge.says}
            </Badge>
          ) : null}
        </Box>
        {lines.map((line) => (
          <T key={line} k="small" tone="soft">
            {line}
          </T>
        ))}
      </Box>
      {ticked !== undefined ? (
        <Tick on={ticked} size={38} />
      ) : end !== undefined ? (
        end
      ) : onPress || to ? (
        <Icon name="next" size={20} color={c.faint} stroke={2.2} />
      ) : null}
    </Box>
  );
  const look = {
    backgroundColor: quiet ? c.fill : c.card,
    borderRadius: round,
    overflow: "hidden",
    ...(on ? { boxShadow: `0px 0px 0px 2.5px ${c.ink}` } : {}),
  } as const;
  return onPress || to ? (
    <Press
      feel="card"
      round={round}
      onPress={onPress}
      to={to}
      label={label}
      {...(ticked === undefined ? { on: on || undefined } : { role: "checkbox" as const, on: ticked })}
      style={look}
    >
      {inside}
    </Press>
  ) : (
    <View style={look}>{inside}</View>
  );
}
