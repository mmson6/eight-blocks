import type { LineItem } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { useSpot } from "../kit/beside";
import { STAGE, useListWidth } from "../kit/in-tab";
import { useShade } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";

/** How wide the letters of a name are, as a part of their size. Wide enough for "Mom" and "William". */
const LETTER = 0.6;

/** A name as large as there is room, so that somebody reads it from the shelf. No word of it is ever cut in two. */
export function BigName({
  children,
  most = 1,
  first = false,
}: {
  readonly children: string;
  /** A part of the largest size. */
  readonly most?: number;
  /** Each word on a line of its own. */
  readonly first?: boolean;
}) {
  const { width } = useLook();
  const shape = useShape();
  const scale = useScale();
  const spot = useSpot();
  const list = useListWidth();
  const room =
    shape === "phone"
      ? width - 40
      : (shape === "wide" && spot?.how === "beside" ? width - list : width) - 100;
  const largest = (shape === "phone" ? 62 : 104 * scale) * most;
  const longest = Math.max(1, ...children.split(/\s+/).map((x) => x.length));
  const size = Math.round(Math.min(largest, Math.max(30, room / (longest * LETTER))));
  return (
    <T
      k="hero"
      w={byOs(700, 600)}
      maxFontSizeMultiplier={1.15}
      style={{ fontSize: size, lineHeight: Math.round(size * 1.06), letterSpacing: -size * 0.042 }}
    >
      {first ? children.replace(/\s+/g, "\n") : children}
    </T>
  );
}

/** "1 bag", and below it what is on its sticker. */
export function BagWords({
  items,
  roasted,
}: {
  readonly items: readonly LineItem[];
  /** "Roasted yesterday" */
  readonly roasted?: string | undefined;
}) {
  const isPhone = useShape() === "phone";
  const bags = items.reduce((n, i) => n + i.quantity, 0);
  const [one] = items;
  const more = [roasted].filter(Boolean).join(", ");
  if (items.length === 1 && one)
    return (
      <Box gap={2}>
        <T w={700} style={{ fontSize: isPhone ? 24 : 28, lineHeight: isPhone ? 30 : 35 }}>
          {isPhone ? w.count(bags, "bag") : `${w.count(bags, "bag")} of ${w.shortCoffee(one.name)}`}
        </T>
        <T k="body" tone="soft">
          {`${isPhone ? `${w.shortCoffee(one.name)}\n` : ""}${one.size}, ${w.grind(one.grind)}${one.decaf ? ", decaf" : ""}${more ? `. ${more}` : ""}`}
        </T>
      </Box>
    );
  return (
    <Box gap={8}>
      <T w={700} style={{ fontSize: isPhone ? 24 : 28, lineHeight: isPhone ? 30 : 35 }}>
        {w.count(bags, "bag")}
      </T>
      {items.map((i) => (
        <View key={i.item}>
          <T w={600} style={{ fontSize: 18, lineHeight: 23 }}>
            {`${i.quantity > 1 ? `${i.quantity} × ` : ""}${w.shortCoffee(i.name)}`}
          </T>
          <T tone="soft">{`${i.size}, ${w.grind(i.grind)}`}</T>
        </View>
      ))}
    </Box>
  );
}

/** The bag to look for, large and at the corner of the page. */
export function BagBehind({ items }: { readonly items: readonly LineItem[] }) {
  const { height: glass } = useLook();
  const shape = useShape();
  const isPhone = shape === "phone";
  const isUpright = shape === "upright";
  const scale = useScale();
  const [first, second] = items;
  if (!first) return null;
  const height = isPhone ? 330 : isUpright ? Math.min(420, glass * STAGE * 0.66) : 540 * scale;
  return (
    <View
      aria-hidden
      pointerEvents="none"
      style={{
        position: "absolute",
        right: isPhone ? -44 : isUpright ? 14 : -34,
        bottom: isPhone ? 120 : isUpright ? -24 : -50 * scale,
        flexDirection: "row",
      }}
    >
      {second ? (
        <View style={{ marginRight: -height * 0.34, marginTop: height * 0.12 }}>
          <BagPicture look={second.look} height={height * 0.88} />
        </View>
      ) : null}
      <BagPicture look={first.look} height={height} />
    </View>
  );
}

/** One thing to know, on the color of a coffee. */
export function LineOnField({
  icon,
  title,
  sub,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly sub?: string;
}) {
  const [ground] = useShade("gray");
  return (
    <Box row gap={12} px={15} py={12} round={20} bg={ground}>
      <Icon name={icon} size={22} stroke={2} />
      <Box flex>
        <T k="row" w={600}>
          {title}
        </T>
        {sub ? (
          <T k="small" tone="soft">
            {sub}
          </T>
        ) : null}
      </Box>
    </Box>
  );
}
