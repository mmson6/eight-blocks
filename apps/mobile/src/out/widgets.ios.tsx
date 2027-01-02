import { plain } from "@eightblocks/phone/platform/plain";
import {
  AccessoryWidgetBackground,
  Capsule,
  Gauge,
  HStack,
  Image,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "@expo/ui/swift-ui";
import {
  aspectRatio,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  kerning,
  lineLimit,
  minimumScaleFactor,
  opacity,
  resizable,
  tint,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { CardSays, ShelfSays, Turn } from "./turns";
import type { Widgets } from "./widgets.types";

// On the home screen, the lock screen and the large clock of an iPhone (App 9.7 to 9.9). Each function goes to a part of the phone that knows
// nothing of our app, as a text. So everything stands inside of it.

/** The page behind a widget opens in the app. */
const card = (s: CardSays, at: WidgetEnvironment) => {
  "widget";
  if (at.widgetFamily === "accessoryInline") return <Text>{s.title}</Text>;
  if (at.widgetFamily === "accessoryCircular")
    return (
      <ZStack modifiers={[widgetURL(s.opens)]}>
        <AccessoryWidgetBackground />
        <Text modifiers={[font({ size: 26, weight: "medium" }), kerning(-1)]}>{s.day || "?"}</Text>
      </ZStack>
    );
  if (at.widgetFamily === "accessoryRectangular")
    return (
      <VStack alignment="leading" spacing={1} modifiers={[widgetURL(s.opens)]}>
        <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(1), minimumScaleFactor(0.8)]}>
          {s.title}
        </Text>
        <Text modifiers={[font({ size: 14 }), lineLimit(2)]}>{s.line}</Text>
      </VStack>
    );
  const isWide = at.widgetFamily === "systemMedium";
  // On a tinted home screen there are no colors of ours.
  const isPlain = at.widgetRenderingMode !== undefined && at.widgetRenderingMode !== "fullColor";
  const ink = isPlain ? "#FFFFFF" : s.ink;
  const soft = isPlain ? "#FFFFFFB8" : s.soft;
  const steps = s.steps;
  return (
    <ZStack
      alignment="bottomTrailing"
      modifiers={[containerBackground(s.ground, "widget"), widgetURL(s.opens)]}
    >
      {s.bag ? (
        <Image
          uiImage={s.bag}
          modifiers={[
            resizable(),
            aspectRatio({ contentMode: "fit" }),
            frame({ height: isWide ? 132 : 84 }),
            opacity(isPlain ? 0.7 : 1),
          ]}
        />
      ) : null}
      <VStack
        alignment="leading"
        spacing={0}
        modifiers={[frame({ maxWidth: 10_000, maxHeight: 10_000, alignment: "topLeading" })]}
      >
        <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle(ink), lineLimit(2)]}>
          {s.title}
        </Text>
        {s.day ? (
          <Text modifiers={[font({ size: isWide ? 64 : 54 }), kerning(-4), foregroundStyle(ink)]}>
            {s.day}
          </Text>
        ) : null}
        <Spacer />
        {isWide && s.more ? (
          <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle(ink), lineLimit(1)]}>
            {s.more}
          </Text>
        ) : null}
        <Text
          modifiers={[
            font({ size: 13 }),
            foregroundStyle(soft),
            lineLimit(isWide ? 1 : 3),
            frame({ maxWidth: isWide ? 220 : s.bag ? 84 : 200, alignment: "leading" }),
          ]}
        >
          {s.line}
        </Text>
        {isWide && typeof steps === "number" ? (
          <HStack spacing={4} modifiers={[frame({ width: 190, height: 16, alignment: "bottom" })]}>
            {[1, 2, 3, 4].map((n) => (
              <Capsule
                key={n}
                modifiers={[foregroundStyle(ink), opacity(n <= steps ? 1 : 0.28), frame({ height: 5 })]}
              />
            ))}
          </HStack>
        ) : null}
      </VStack>
    </ZStack>
  );
};

const shelf = (s: ShelfSays, at: WidgetEnvironment) => {
  "widget";
  const [first] = s.bags;
  if (at.widgetFamily === "accessoryInline")
    return <Text>{first ? `${first.name}, day ${first.days}` : s.line}</Text>;
  if (at.widgetFamily === "accessoryCircular")
    return first ? (
      <Gauge
        value={first.part}
        currentValueLabel={<Text modifiers={[font({ size: 20, weight: "medium" })]}>{first.days}</Text>}
        modifiers={[gaugeStyle("circularCapacity"), widgetURL(s.opens)]}
      />
    ) : (
      <ZStack modifiers={[widgetURL(s.opens)]}>
        <AccessoryWidgetBackground />
        <Image systemName="cup.and.saucer" />
      </ZStack>
    );
  if (at.widgetFamily === "accessoryRectangular")
    return (
      <VStack alignment="leading" spacing={1} modifiers={[widgetURL(s.opens)]}>
        <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(1)]}>
          {first ? `${first.name}, day ${first.days}` : s.title}
        </Text>
        <Text modifiers={[font({ size: 14 }), lineLimit(2)]}>{first ? first.state : s.line}</Text>
      </VStack>
    );
  const isDark = at.colorScheme === "dark";
  const ink = isDark ? "#F6F5F3" : "#15171A";
  const soft = isDark ? "#A2A7AD" : "#60656B";
  return (
    <VStack
      alignment="leading"
      spacing={8}
      modifiers={[
        containerBackground(isDark ? "#1B1D20" : "#FFFFFF", "widget"),
        widgetURL(s.opens),
        frame({ maxWidth: 10_000, maxHeight: 10_000, alignment: "topLeading" }),
      ]}
    >
      <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle(ink)]}>{s.title}</Text>
      <Spacer />
      {s.bags.slice(0, at.widgetFamily === "systemMedium" ? 3 : 2).map((b) => (
        <HStack key={`${b.name} ${b.days}`} spacing={10}>
          <Gauge
            value={b.part}
            currentValueLabel={
              <Text modifiers={[font({ size: 17, weight: "medium" }), foregroundStyle(ink)]}>{b.days}</Text>
            }
            modifiers={[gaugeStyle("circularCapacity"), tint(b.color), frame({ width: 42, height: 42 })]}
          />
          <VStack alignment="leading" spacing={0}>
            <Text modifiers={[font({ size: 14, weight: "semibold" }), foregroundStyle(ink), lineLimit(1)]}>
              {b.name}
            </Text>
            <Text
              modifiers={[font({ size: 12 }), foregroundStyle(soft), lineLimit(1), minimumScaleFactor(0.8)]}
            >
              {b.state}
            </Text>
          </VStack>
        </HStack>
      ))}
      {s.bags.length === 0 ? (
        <Text modifiers={[font({ size: 14 }), foregroundStyle(soft)]}>{s.line}</Text>
      ) : null}
      {s.bags.length === 0 ? <Spacer /> : null}
    </VStack>
  );
};

const NextPickup = createWidget<CardSays>("NextPickup", card);
const NextRoast = createWidget<CardSays>("NextRoast", card);
const AtHome = createWidget<ShelfSays>("AtHome", shelf);

/** Each change has its moment, and the phone brings it by itself. */
const entries = <S extends object>(turns: readonly Turn<S>[]) =>
  turns.map(({ from, says }) => ({ date: new Date(from), props: plain(says) }));
export const widgets: Widgets = {
  pickup: (turns) => NextPickup.updateTimeline(entries(turns)),
  roast: (turns) => NextRoast.updateTimeline(entries(turns)),
  shelf: (turns) => AtHome.updateTimeline(entries(turns)),
};
