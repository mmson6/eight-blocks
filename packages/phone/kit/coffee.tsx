import type { CoffeeLook } from "@eightblocks/contracts";
import type { Href } from "expo-router";
import { type ReactNode, useState } from "react";
import { Platform, View, type ViewStyle } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { fileAt } from "../api/site";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { STRONG } from "../look/type";
import { Box } from "./box";
import { Photo } from "./photo";
import { Press } from "./press";
import { On, T } from "./text";

/** Bags are cut out so that they are as wide as this part of their height (packages/adapters/src/services/cut-out.ts). */
const WIDTH = 0.6;

/** A bag that stands alone. Its shadow follows its own outline. */
export function BagPicture({
  look,
  height,
  alt = "",
}: {
  readonly look: CoffeeLook;
  readonly height: number;
  readonly alt?: string;
}) {
  const [y, blur] = [height * 0.05, height * 0.06];
  const shadow: ViewStyle =
    Platform.OS === "ios"
      ? {
          shadowColor: "#000000",
          shadowOpacity: 0.26,
          shadowRadius: blur,
          shadowOffset: { width: 0, height: y },
        }
      : { filter: `drop-shadow(0px ${y}px ${blur}px rgba(0,0,0,0.26))` };
  return (
    <View style={[{ height, width: height * WIDTH }, shadow]}>
      {look.bag ? (
        <Photo
          source={{ uri: fileAt(look.bag) }}
          style={{ width: "100%", height: "100%" }}
          contentFit="contain"
          contentPosition="bottom"
          transition={120}
          alt={alt}
        />
      ) : (
        <DrawnBag color={fieldOf(look.color).field} alt={alt} />
      )}
    </View>
  );
}

/** For a shop whose picture has no plain background: a bag without a name on it. */
function DrawnBag({ color, alt }: { readonly color: string; readonly alt: string }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 60 100" accessible={alt !== ""} accessibilityLabel={alt}>
      <Path d="M6 6h48l2 14v74a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V20z" fill="#CDA877" />
      <Path d="M54 6l2 14v74a4 4 0 0 1-4 4h-4V6z" fill="#B28D5E" />
      <Rect x="6" y="3" width="48" height="9" rx="1.5" fill="#BE9868" />
      <Path d="M4 20l52 0" stroke="#A98453" strokeWidth="0.8" />
      <Rect x="13" y="42" width="30" height="34" rx="1.5" fill="#FBF8F2" />
      <Rect x="17" y="47" width="6" height="6" rx="3" fill={color} />
      <Path d="M17 60h20M17 65h14" stroke="#B9B1A4" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  );
}

/** A small square in the color of the coffee, at the front of a row. */
export function Thumb({
  look,
  size = byOs(52, 56),
  circle = false,
}: {
  readonly look: CoffeeLook;
  readonly size?: number;
  readonly circle?: boolean;
}) {
  return (
    <Box
      at="center"
      spread="center"
      w={size}
      h={size}
      round={circle ? size / 2 : size * 0.27}
      bg={fieldOf(look.color).field}
      style={{ overflow: "hidden" }}
      aria-hidden
    >
      <BagPicture look={look} height={size * 0.86} />
    </Box>
  );
}

/** Which coffee a page is about, below its title. */
export function CoffeeLine({
  look,
  title,
  sub,
  size = 56,
}: {
  readonly look: CoffeeLook;
  readonly title: string;
  readonly sub: string;
  readonly size?: number;
}) {
  return (
    <Box row gap={14}>
      <Thumb look={look} size={size} />
      <Box flex>
        <T k="row" w={STRONG}>
          {title}
        </T>
        <T k="small" tone="soft">
          {sub}
        </T>
      </Box>
    </Box>
  );
}

/** A coffee in a list: its bag on its color, and what one wants to know. */
export function CoffeeCard({
  name,
  look,
  price,
  sub,
  state,
  isReady = false,
  to,
  onHold,
  width,
}: {
  readonly name: string;
  readonly look: CoffeeLook;
  readonly price: string;
  readonly sub: string;
  /** "Ready now", "Roasts Fri, Apr 16" */
  readonly state: string;
  readonly isReady?: boolean;
  readonly to: Href;
  readonly onHold?: (() => void) | undefined;
  /** In a strip. In a list it takes the room that it gets. */
  readonly width?: number;
}) {
  const { text, large } = useLook();
  const height = 206;
  // "Huehuetenango" is nearly as wide as the whole card, so no price fits beside it. In large letters that is true of many names.
  const isBelow = /[^\s-]{13}/.test(name) || (large && width !== undefined);
  return (
    <Press
      feel="card"
      to={to}
      onHold={onHold}
      style={width ? { width: width * Math.min(text, 1.6) } : { flex: 1 }}
    >
      <Box
        at="center"
        spread="end"
        h={height}
        round={byOs(26, 22)}
        bg={fieldOf(look.color).field}
        style={{ overflow: "hidden" }}
      >
        <View style={{ marginBottom: 16 }}>
          <BagPicture look={look} height={height * 0.84} />
        </View>
      </Box>
      <Box gap={1} pt={10} px={4}>
        {isBelow ? (
          <T w={STRONG}>{name}</T>
        ) : (
          <Box row at="start" gap={12} spread="between">
            <T w={STRONG} flex>
              {name}
            </T>
            <T>{price}</T>
          </Box>
        )}
        <T k="note" tone="soft">
          {sub}
        </T>
        <T k="note" tone={isReady ? "link" : "soft"} w={isReady ? 600 : 400}>
          {state}
        </T>
        {isBelow ? <T>{price}</T> : null}
      </Box>
    </Press>
  );
}

/** The next roast of a shop: the day large, because that is what coffee is about. */
export function RoastTile({
  weekday,
  date,
  shop,
  until,
  look,
  to,
  isNext = false,
}: {
  readonly weekday: string;
  readonly date: string;
  readonly shop: string;
  readonly until: string;
  readonly look: CoffeeLook;
  readonly to: Href;
  /** The first one stands on the color of its coffee, the others on a card. */
  readonly isNext?: boolean;
}) {
  const { c, text } = useLook();
  const field = isNext ? fieldOf(look.color) : null;
  const k = Math.min(text, 1.4);
  return (
    <Press
      feel="card"
      to={to}
      round={byOs(26, 22)}
      style={{
        width: 158 * k,
        height: 196 * k,
        padding: 16,
        justifyContent: "space-between",
        backgroundColor: field?.field ?? c.card,
        overflow: "hidden",
      }}
    >
      <On field={field}>
        <View style={{ position: "absolute", right: -6, top: 14 }}>
          <BagPicture look={look} height={92} />
        </View>
        <Box gap={8}>
          <T k="small" w={600}>
            {weekday}
          </T>
          <T k="date">{date}</T>
        </Box>
        <Box gap={1}>
          <T k="small" w={600} lines={2}>
            {shop}
          </T>
          <T k="note" tone="soft">
            {until}
          </T>
        </Box>
      </On>
    </Press>
  );
}

/** The one thing that matters now, on the color of its coffee (App 2.1 to 2.5, 6.14). */
export function Hero({
  look,
  over,
  title,
  sub,
  aside,
  to,
  children,
  height = 440,
  bag = 300,
  low = 18,
  right = -6,
  alt,
}: {
  readonly look: CoffeeLook;
  readonly over?: string;
  readonly title: ReactNode;
  readonly sub?: string | undefined;
  /** Beside the bag, above the buttons. */
  readonly aside?: ReactNode;
  readonly to?: Href | undefined;
  /** The buttons. */
  readonly children?: ReactNode;
  readonly height?: number;
  readonly bag?: number;
  /** So far above the edge the bag ends. Below zero it stands out of the card. */
  readonly low?: number;
  readonly right?: number;
  /** Whose bag it is, if no word says it. */
  readonly alt?: string;
}) {
  const { text, large } = useLook();
  const field = fieldOf(look.color);
  // Below a long name the bag is smaller, so that no word lies on it. In large letters the words beside it get some of its place.
  const [high, setHigh] = useState(0);
  const [end, setEnd] = useState(0);
  const most = large ? bag * 0.76 : bag;
  const room = high > 0 && end > 0 ? high - low - end + 4 : most;
  const inside = (
    <>
      <View style={{ position: "absolute", right, bottom: low }}>
        <BagPicture look={look} height={Math.max(140, Math.min(most, room))} {...(alt ? { alt } : {})} />
      </View>
      <Box flex p={20} spread="between" gap={16}>
        <Box gap={8} onLayout={({ nativeEvent: { layout: l } }) => setEnd(Math.round(l.y + l.height))}>
          {over ? (
            <T tone="soft" w={600}>
              {over}
            </T>
          ) : null}
          {typeof title === "string" ? <T k="hero">{title}</T> : title}
          {sub ? <T tone="soft">{sub}</T> : null}
        </Box>
        {aside ? (
          <Box style={{ width: 160 * Math.min(text, 1.35), paddingBottom: children ? 66 : 0 }}>{aside}</Box>
        ) : null}
      </Box>
    </>
  );
  return (
    <On field={field}>
      <Box
        round={byOs(34, 28)}
        onLayout={(e) => setHigh(Math.round(e.nativeEvent.layout.height))}
        style={{
          minHeight: height * Math.min(text, 1.3),
          backgroundColor: field.field,
          overflow: "hidden",
        }}
      >
        {to ? (
          <Press feel="row" to={to} style={{ flex: 1 }}>
            {inside}
          </Press>
        ) : (
          <View accessible style={{ flex: 1 }}>
            {inside}
          </View>
        )}
        {children ? (
          <Box row gap={10} style={{ position: "absolute", left: 14, right: 14, bottom: 14 }}>
            {children}
          </Box>
        ) : null}
      </Box>
    </On>
  );
}
