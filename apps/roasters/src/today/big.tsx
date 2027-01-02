import type { CoffeeLook } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { On, T } from "@eightblocks/phone/kit/text";
import type { Field } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { ClockLine } from "../kit/clock-line";
import { Beside } from "../kit/pane";
import { Amount, Badge, Swatch } from "../kit/parts";
import { useRoom, useScale, useShape } from "../kit/shape";
import type { CoffeeCount } from "./matters";

/**
 * The one thing to do now, as large as there is room. On a phone it is a card, on a tablet a half of the screen, and both say the same. The color
 * says what it is from the other side of the shop: dark is work, amber waits for an answer, red must not go out, and a coffee's own color is somebody
 * at the counter.
 */
export interface Big {
  readonly field: Field;
  /** What it is about, small and on top: with a sign, or as a badge. */
  readonly sign?: { readonly icon?: IconName; readonly says: string; readonly isBadge?: boolean } | undefined;
  /** At the other end of this line. */
  readonly end?: string | undefined;
  readonly title?: string;
  readonly amount?: { readonly n: string; readonly unit: string };
  readonly sub?: string | undefined;
  readonly coffees?: readonly CoffeeCount[];
  /** The bag to look for. It stands at the corner of a tablet. */
  readonly bag?: CoffeeLook | undefined;
  /** The first one is the one to press. */
  readonly buttons: ReactNode;
  /** On a tablet they stand beside each other, each as wide as its words. */
  readonly isBeside?: boolean;
}

/** The colors of what waits for an answer. */
export function useAmber(): Field {
  const { c } = useLook();
  return { field: c.amber, ink: c.onAmber, soft: c.onAmber };
}
/** Something that could make somebody ill, or that nobody should sell. */
export function useRed(): Field {
  const { c } = useLook();
  return { field: c.paleDanger, ink: c.onPaleDanger, soft: c.onPaleDanger };
}
/** The dark one. */
export function useNowField(): Field {
  const { c } = useLook();
  return { field: c.now, ink: c.onNow, soft: c.softNow };
}

function Sign({ sign, end, k }: Pick<Big, "sign" | "end"> & { readonly k: "small" | "body" }) {
  if (!sign && !end) return null;
  return (
    <Box row gap={9} spread="between">
      {sign?.isBadge ? (
        <Badge icon={sign.icon}>{sign.says}</Badge>
      ) : sign ? (
        <Box row gap={8} style={{ flexShrink: 1 }}>
          {sign.icon ? <Icon name={sign.icon} size={k === "body" ? 26 : 20} stroke={2.2} /> : null}
          <T
            k={k}
            w={600}
            tone={sign.icon ? "ink" : "soft"}
            style={{ flexShrink: 1, ...(k === "body" && !sign.icon ? { fontSize: 24, lineHeight: 30 } : {}) }}
          >
            {sign.says}
          </T>
        </Box>
      ) : null}
      {end ? (
        <T k="small" tone="soft" right style={{ flexShrink: 1 }}>
          {end}
        </T>
      ) : null}
    </Box>
  );
}

function Coffees({ all, isLarge }: { readonly all: readonly CoffeeCount[]; readonly isLarge: boolean }) {
  const { c, width, large } = useLook();
  return (
    <View>
      {all.map((one) => (
        <Box
          key={one.name}
          row
          gap={isLarge ? 16 : 12}
          style={{ minHeight: isLarge ? 64 : 46, borderTopWidth: 1, borderColor: c.lineNow }}
        >
          <Swatch color={one.color} w={isLarge ? 12 : 8} h={isLarge ? 40 : 26} />
          {/* Very large letters need the whole width for the name. */}
          <Box flex row={!large} gap={large ? 0 : isLarge ? 16 : 12} py={large ? 6 : 0}>
            <T
              w={isLarge ? 600 : 500}
              flex={!large}
              style={isLarge ? { fontSize: 22, lineHeight: 28 } : { fontSize: 17, lineHeight: 22 }}
            >
              {one.name}
            </T>
            {isLarge && width >= 1000 && one.rings && one.rings < 9 ? <Rings n={one.rings} /> : null}
            <T
              w={500}
              sums
              right={!large}
              style={
                isLarge ? { fontSize: 22, lineHeight: 28, minWidth: 112 } : { fontSize: 17, lineHeight: 22 }
              }
            >
              {one.says}
            </T>
          </Box>
        </Box>
      ))}
    </View>
  );
}
function Rings({ n }: { readonly n: number }) {
  const { c } = useLook();
  return (
    <Box row gap={6} aria-hidden>
      {Array.from({ length: n }, (_, i) => i).map((i) => (
        <View
          key={i}
          style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2.5, borderColor: c.softNow }}
        />
      ))}
    </Box>
  );
}

const SHOWN_ON_PHONE = 5;

export function BigCard({ field, sign, end, title, amount, sub, coffees = [], buttons }: Big) {
  const { width } = useLook();
  return (
    <On field={field}>
      <Box bg={field.field} round={CARD_ROUND} px={18} pt={16} pb={16} gap={4}>
        <Sign sign={sign} end={end} k="small" />
        {amount ? <Amount n={amount.n} unit={amount.unit} size={78} room={width - 68} /> : null}
        {title ? (
          <T k={title.length < 14 ? "first" : "hero"} style={{ marginTop: 6 }}>
            {title}
          </T>
        ) : null}
        {sub ? (
          <T k="body" tone="soft">
            {sub}
          </T>
        ) : null}
        {coffees.length > 0 ? (
          <Box pt={8}>
            <Coffees all={coffees.slice(0, SHOWN_ON_PHONE)} isLarge={false} />
            {coffees.length > SHOWN_ON_PHONE ? (
              <T tone="soft">{`and ${coffees.length - SHOWN_ON_PHONE} more`}</T>
            ) : null}
          </Box>
        ) : null}
        <Box gap={8} pt={12}>
          {buttons}
        </Box>
      </Box>
    </On>
  );
}

const SHOWN_ON_TABLET = 5;

/** The same as the left half of a tablet that lies, or the upper half of one that stands. */
export function BigHalf({
  field,
  sign,
  end,
  title,
  amount,
  sub,
  coffees = [],
  bag,
  buttons,
  isBeside = false,
}: Big) {
  const room = useRoom();
  const shape = useShape();
  const scale = useScale();
  const { width, height } = useLook();
  const isWide = shape === "wide";
  const size = (title ? (title.length < 12 ? 104 : title.length < 28 ? 84 : 66) : 0) * scale;
  return (
    <On field={field}>
      <View
        style={{
          backgroundColor: field.field,
          overflow: "hidden",
          ...(isWide ? { width: "50%", height: "100%" } : { minHeight: height * 0.46 }),
        }}
      >
        {bag ? (
          <View aria-hidden style={{ position: "absolute", right: -36, bottom: -44 }}>
            <BagPicture look={bag} height={440 * scale} />
          </View>
        ) : null}
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: room.top + (isWide ? 24 : 8) * scale,
            paddingBottom: isWide ? room.bottom + 22 : 28,
            paddingLeft: room.left + 44 * scale,
            paddingRight: 40 * scale,
            gap: 8,
          }}
        >
          <Sign sign={sign} end={end} k="body" />
          {amount ? (
            <Amount
              n={amount.n}
              unit={amount.unit}
              size={(isWide ? 176 : 132) * scale}
              unitSize={26}
              room={(isWide ? width / 2 : width) - room.left - 84 * scale}
            />
          ) : null}
          {title ? (
            <T
              k="hero"
              w={byOs(700, 500)}
              maxFontSizeMultiplier={1.2}
              style={{
                fontSize: size,
                lineHeight: size * 1.04,
                letterSpacing: -size * 0.042,
                marginTop: 8,
              }}
            >
              {title}
            </T>
          ) : null}
          {sub ? (
            <T k="h3" w={500} style={{ maxWidth: 480 }}>
              {sub}
            </T>
          ) : null}
          {coffees.length > 0 ? (
            <Coffees all={coffees.slice(0, isWide ? SHOWN_ON_TABLET : 3)} isLarge />
          ) : null}
          {coffees.length > (isWide ? SHOWN_ON_TABLET : 3) ? (
            <T k="body" tone="soft">{`and ${coffees.length - (isWide ? SHOWN_ON_TABLET : 3)} more`}</T>
          ) : null}
          <View style={{ flexGrow: 1, minHeight: 16 }} />
          {isBeside || bag ? <Beside>{buttons}</Beside> : buttons}
        </ScrollView>
        <ClockLine ground={field.field} />
      </View>
    </On>
  );
}
