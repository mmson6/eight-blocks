import { plain } from "@eightblocks/phone/platform/plain";
import { AccessoryWidgetBackground, Capsule, HStack, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  opacity,
  privacySensitive,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { CountSays, NextSays, RoastSays, Turn } from "./turns";
import type { OfShops, Widgets } from "./widgets.types";

// On the home screen and the lock screen of an iPhone and an iPad (roasters 9.4, 9.5). Each function goes to a part of the phone that knows
// nothing of our app, as a text. So everything stands inside of it.

/** Which shop this widget shows. Whoever works for one never sees the question. For all others the name of the shop stands on it. */
type At = WidgetEnvironment<{ readonly shop?: string }>;

const roast = (p: OfShops<RoastSays>, at: At) => {
  "widget";
  const s = p.shops[at.configuration?.shop ?? ""] ?? p.shops[p.last] ?? Object.values(p.shops)[0];
  if (!s)
    return (
      <Text
        modifiers={[font({ size: 14 }), containerBackground("#15171A", "widget"), foregroundStyle("#FFFFFF")]}
      >
        Open the app and sign in
      </Text>
    );
  const isOneOfSeveral = Object.keys(p.shops).length > 1;
  const [few, what] = s.few;
  if (at.widgetFamily === "accessoryInline")
    return <Text>{`${s.title}, ${s.big} ${s.unit}${isOneOfSeveral ? `, ${s.shop}` : ""}`}</Text>;
  if (at.widgetFamily === "accessoryCircular")
    return (
      <ZStack modifiers={[widgetURL(s.opens)]}>
        <AccessoryWidgetBackground />
        <VStack spacing={-3}>
          <Text modifiers={[font({ size: 24, weight: "medium" }), lineLimit(1), minimumScaleFactor(0.6)]}>
            {few || s.big}
          </Text>
          <Text modifiers={[font({ size: 9, weight: "semibold" }), lineLimit(1)]}>{what || s.unit}</Text>
        </VStack>
      </ZStack>
    );
  if (at.widgetFamily === "accessoryRectangular")
    return (
      <VStack alignment="leading" spacing={1} modifiers={[widgetURL(s.opens)]}>
        <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(1), minimumScaleFactor(0.8)]}>
          {`${s.title}${isOneOfSeveral ? `, ${s.shop}` : ""}`}
        </Text>
        <Text modifiers={[font({ size: 14 }), lineLimit(1), minimumScaleFactor(0.8)]}>
          {`${s.big} ${s.unit}`.trim()}
        </Text>
        <Text modifiers={[font({ size: 14 }), lineLimit(1), minimumScaleFactor(0.8)]}>{s.line}</Text>
      </VStack>
    );
  const isPlain = at.widgetRenderingMode !== undefined && at.widgetRenderingMode !== "fullColor";
  const isLarge = at.widgetFamily === "systemLarge";
  if ((at.widgetFamily === "systemMedium" || isLarge) && s.coffees.length > 0) {
    const isDark = at.colorScheme === "dark";
    const ink = isPlain || isDark ? "#F6F5F3" : "#15171A";
    const soft = isPlain || isDark ? "#A2A7AD" : "#60656B";
    const most = isLarge ? 9 : 3;
    const more = s.coffees.length - most;
    return (
      <VStack
        alignment="leading"
        spacing={7}
        modifiers={[
          containerBackground(isDark ? "#1B1D20" : "#FFFFFF", "widget"),
          widgetURL(s.opens),
          frame({ maxWidth: 10_000, maxHeight: 10_000, alignment: "topLeading" }),
        ]}
      >
        <HStack>
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(ink), lineLimit(1)]}>
            {`${s.title} at ${s.shop}`}
          </Text>
          <Spacer />
          <Text modifiers={[font({ size: 12 }), monospacedDigit(), foregroundStyle(soft)]}>{s.asOf}</Text>
        </HStack>
        {s.coffees.slice(0, more === 1 ? most + 1 : most).map((c) => (
          <HStack key={c.name} spacing={9}>
            <Capsule modifiers={[foregroundStyle(c.color), frame({ width: 6, height: 18 })]} />
            <Text modifiers={[font({ size: 15 }), foregroundStyle(ink), lineLimit(1)]}>{c.name}</Text>
            <Spacer />
            <Text modifiers={[font({ size: 15 }), monospacedDigit(), foregroundStyle(ink), lineLimit(1)]}>
              {c.says}
            </Text>
          </HStack>
        ))}
        <Spacer />
        <Text modifiers={[font({ size: 12 }), foregroundStyle(soft), lineLimit(1)]}>
          {`${more > 1 ? `and ${more} more. ` : ""}${s.big} ${s.unit}, ${s.line}`}
        </Text>
      </VStack>
    );
  }
  const soft = "#FFFFFFB8";
  return (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[
        containerBackground("#15171A", "widget"),
        widgetURL(s.opens),
        frame({ maxWidth: 10_000, maxHeight: 10_000, alignment: "topLeading" }),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle("#FFFFFF"), lineLimit(1)]}>
          {s.title}
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 11 }), monospacedDigit(), foregroundStyle(soft)]}>{s.asOf}</Text>
      </HStack>
      <HStack alignment="firstTextBaseline" spacing={3}>
        <Text
          modifiers={[
            font({ size: 42 }),
            kerning(-2),
            foregroundStyle("#FFFFFF"),
            lineLimit(1),
            minimumScaleFactor(0.6),
          ]}
        >
          {s.big}
        </Text>
        <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle("#FFFFFF")]}>{s.unit}</Text>
      </HStack>
      <Spacer />
      {s.of > 0 && s.of <= 12 ? (
        <HStack spacing={3} modifiers={[frame({ height: 14 })]}>
          {Array.from({ length: s.of }, (_, i) => i + 1).map((n) => (
            <Capsule
              key={n}
              modifiers={[foregroundStyle("#FFFFFF"), opacity(n <= s.done ? 1 : 0.3), frame({ height: 5 })]}
            />
          ))}
        </HStack>
      ) : null}
      <Text modifiers={[font({ size: 12 }), foregroundStyle(soft), lineLimit(2)]}>{s.line}</Text>
      {isOneOfSeveral ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(soft), lineLimit(1)]}>{s.shop}</Text>
      ) : null}
    </VStack>
  );
};

const count = (p: OfShops<CountSays>, at: At) => {
  "widget";
  const s = p.shops[at.configuration?.shop ?? ""] ?? p.shops[p.last] ?? Object.values(p.shops)[0];
  const isDark = at.colorScheme === "dark";
  const isPlain = at.widgetRenderingMode !== undefined && at.widgetRenderingMode !== "fullColor";
  const ink = isPlain || isDark ? "#F6F5F3" : "#15171A";
  const soft = isPlain || isDark ? "#A2A7AD" : "#60656B";
  const ground = containerBackground(isDark ? "#1B1D20" : "#FFFFFF", "widget");
  if (!s)
    return (
      <Text modifiers={[font({ size: 14 }), foregroundStyle(ink), ground]}>Open the app and sign in</Text>
    );
  const isOneOfSeveral = Object.keys(p.shops).length > 1;
  return (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[
        ground,
        widgetURL(s.opens),
        frame({ maxWidth: 10_000, maxHeight: 10_000, alignment: "topLeading" }),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(ink), lineLimit(1)]}>
          {s.title}
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 11 }), monospacedDigit(), foregroundStyle(soft)]}>{s.asOf}</Text>
      </HStack>
      <Text
        modifiers={[
          font({ size: s.big.length > 4 ? 36 : 46 }),
          kerning(-2),
          foregroundStyle(ink),
          lineLimit(1),
          minimumScaleFactor(0.5),
          ...(s.isMoney ? [privacySensitive()] : []),
        ]}
      >
        {s.big}
      </Text>
      <Spacer />
      <Text
        modifiers={[
          font({ size: 12 }),
          foregroundStyle(soft),
          lineLimit(isOneOfSeveral ? 2 : 3),
          ...(s.isMoney ? [privacySensitive()] : []),
        ]}
      >
        {s.line}
      </Text>
      {isOneOfSeveral ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(soft), lineLimit(1)]}>{s.shop}</Text>
      ) : null}
    </VStack>
  );
};

const next = (p: OfShops<NextSays>, at: At) => {
  "widget";
  const s = p.shops[at.configuration?.shop ?? ""] ?? p.shops[p.last] ?? Object.values(p.shops)[0];
  const isDark = at.colorScheme === "dark";
  const isPlain = at.widgetRenderingMode !== undefined && at.widgetRenderingMode !== "fullColor";
  const ink = isPlain || isDark ? "#F6F5F3" : "#15171A";
  const soft = isPlain || isDark ? "#A2A7AD" : "#60656B";
  const ground = containerBackground(isDark ? "#1B1D20" : "#FFFFFF", "widget");
  if (!s)
    return (
      <Text modifiers={[font({ size: 14 }), foregroundStyle(ink), ground]}>Open the app and sign in</Text>
    );
  const isOneOfSeveral = Object.keys(p.shops).length > 1;
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[
        ground,
        widgetURL(s.opens),
        frame({ maxWidth: 10_000, maxHeight: 10_000, alignment: "topLeading" }),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(ink), lineLimit(1)]}>
          {s.title}
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 11 }), monospacedDigit(), foregroundStyle(soft)]}>{s.asOf}</Text>
      </HStack>
      <Spacer />
      {s.roasts.slice(0, isOneOfSeveral ? 2 : 3).map((r) => (
        <HStack key={`${r.day} ${r.date}`} spacing={7}>
          <Text
            modifiers={[
              font({ size: 13 }),
              foregroundStyle(soft),
              frame({ width: 30, alignment: "leading" }),
            ]}
          >
            {r.day}
          </Text>
          <Text
            modifiers={[
              font({ size: 22 }),
              monospacedDigit(),
              kerning(-1),
              foregroundStyle(ink),
              frame({ width: 30, alignment: "leading" }),
            ]}
          >
            {r.date}
          </Text>
          <Spacer />
          <Text
            modifiers={[font({ size: 12 }), foregroundStyle(soft), lineLimit(1), minimumScaleFactor(0.8)]}
          >
            {r.bags}
          </Text>
        </HStack>
      ))}
      {s.line ? <Text modifiers={[font({ size: 13 }), foregroundStyle(soft)]}>{s.line}</Text> : null}
      {isOneOfSeveral ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(soft), lineLimit(1)]}>{s.shop}</Text>
      ) : null}
    </VStack>
  );
};

const RoastToday = createWidget<OfShops<RoastSays>, { shop: string }>("RoastToday", roast);
const OnTheShelf = createWidget<OfShops<CountSays>, { shop: string }>("OnTheShelf", count);
const ThisWeek = createWidget<OfShops<CountSays>, { shop: string }>("ThisWeek", count);
const NextRoasts = createWidget<OfShops<NextSays>, { shop: string }>("NextRoasts", next);

/** Each change has its moment, and the phone brings it by itself. */
const entries = <S extends object>(turns: readonly Turn<S>[]) =>
  turns.map(({ from, says }) => ({ date: new Date(from), props: plain(says) }));

export const widgets: Widgets = {
  roast: (turns) => RoastToday.updateTimeline(entries(turns)),
  shelf: (turns) => OnTheShelf.updateTimeline(entries(turns)),
  week: (turns) => ThisWeek.updateTimeline(entries(turns)),
  next: (turns) => NextRoasts.updateTimeline(entries(turns)),
  shops: (all) => {
    const choice = [
      { name: "The one I opened last", value: "opened_last" },
      ...all.map((s) => ({ name: s.name, value: s.slug })),
    ];
    for (const w of [RoastToday, OnTheShelf, ThisWeek, NextRoasts])
      w.setConfigurationParameterEnum("shop", choice);
  },
};
