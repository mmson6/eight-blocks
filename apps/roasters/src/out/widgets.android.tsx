import { plain } from "@eightblocks/phone/platform/plain";
import { Box, Column, LinearProgressIndicator, Row, Spacer, Text } from "@expo/ui/jetpack-compose";
import {
  background,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  height,
  openURL,
  padding,
  paddingAll,
  width,
} from "@expo/ui/jetpack-compose/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { CountSays, NextSays, RoastSays, Turn } from "./turns";
import type { OfShops, Widgets } from "./widgets.types";

// On the home screen of an Android phone (roasters 9.4). It has no list of what comes later. So the widget gets all of it, and takes what is true
// now each time the phone draws it. It has no question for the shop either: it shows the one that was open last, with its name.
//
// A widget there knows no weights and no "to the other end". So a line with two ends is a box: a row as wide as the box, and the end over it.

interface All<Says> {
  readonly turns: readonly Turn<OfShops<Says>>[];
}

const roast = (p: All<RoastSays>) => {
  "widget";
  const now = Date.now();
  const all = p.turns.filter((t) => t.from <= now).at(-1)?.says ?? p.turns[0]?.says;
  const s = all ? (all.shops[all.last] ?? Object.values(all.shops)[0]) : undefined;
  if (!s)
    return (
      <Column modifiers={[fillMaxSize(), background("#15171A"), cornerRadius(24), paddingAll(16)]}>
        <Text color="#FFFFFF" style={{ fontSize: 15, fontWeight: "700" }}>
          Open the app and sign in
        </Text>
      </Column>
    );
  const soft = "#FFFFFFB8";
  return (
    <Column
      modifiers={[fillMaxSize(), background("#15171A"), cornerRadius(24), paddingAll(16), openURL(s.opens)]}
    >
      <Box contentAlignment="centerEnd" modifiers={[fillMaxWidth()]}>
        <Row modifiers={[fillMaxWidth()]}>
          <Text color={"#FFFFFF"} maxLines={1} style={{ fontSize: 12, fontWeight: "700" }}>
            {s.title}
          </Text>
        </Row>
        <Text color={soft} style={{ fontSize: 11 }}>
          {s.asOf}
        </Text>
      </Box>
      <Row verticalAlignment="bottom">
        <Text color="#FFFFFF" maxLines={1} style={{ fontSize: 40 }}>
          {s.big}
        </Text>
        <Text color="#FFFFFF" style={{ fontSize: 14 }} modifiers={[padding(4, 0, 0, 8)]}>
          {s.unit}
        </Text>
      </Row>
      {s.of > 0 ? (
        <LinearProgressIndicator
          progress={s.done / s.of}
          color="#FFFFFF"
          trackColor="#FFFFFF40"
          modifiers={[fillMaxWidth(), height(6)]}
        />
      ) : null}
      <Text color={soft} maxLines={2} style={{ fontSize: 12 }} modifiers={[padding(0, 6, 0, 0)]}>
        {s.line}
      </Text>
      <Text color={soft} maxLines={1} style={{ fontSize: 11 }} modifiers={[padding(0, 2, 0, 0)]}>
        {s.shop}
      </Text>
    </Column>
  );
};

/** The same coffee by coffee, for whoever has room for it. On an iPhone this is the larger size of the one above. */
const plan = (p: All<RoastSays>, at: WidgetEnvironment) => {
  "widget";
  const now = Date.now();
  const all = p.turns.filter((t) => t.from <= now).at(-1)?.says ?? p.turns[0]?.says;
  const s = all ? (all.shops[all.last] ?? Object.values(all.shops)[0]) : undefined;
  const isDark = at.colorScheme === "dark";
  const ink = isDark ? "#F6F5F3" : "#15171A";
  const soft = isDark ? "#A2A7AD" : "#60656B";
  const ground = background(isDark ? "#1E2124" : "#FFFFFF");
  if (!s)
    return (
      <Column modifiers={[fillMaxSize(), ground, cornerRadius(24), paddingAll(16)]}>
        <Text color={ink} style={{ fontSize: 15, fontWeight: "700" }}>
          Open the app and sign in
        </Text>
      </Column>
    );
  return (
    <Column modifiers={[fillMaxSize(), ground, cornerRadius(24), paddingAll(16), openURL(s.opens)]}>
      <Box contentAlignment="centerEnd" modifiers={[fillMaxWidth()]}>
        <Row modifiers={[fillMaxWidth()]}>
          <Text color={ink} maxLines={1} style={{ fontSize: 13, fontWeight: "700" }}>
            {`${s.title} at ${s.shop}`}
          </Text>
        </Row>
        <Text color={soft} style={{ fontSize: 12 }}>
          {s.asOf}
        </Text>
      </Box>
      {s.coffees.slice(0, 4).map((c) => (
        <Box key={c.name} contentAlignment="centerEnd" modifiers={[fillMaxWidth(), padding(0, 8, 0, 0)]}>
          <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
            <Spacer modifiers={[width(6), height(18), background(c.color), cornerRadius(3)]} />
            <Text color={ink} maxLines={1} style={{ fontSize: 15 }} modifiers={[padding(9, 0, 92, 0)]}>
              {c.name}
            </Text>
          </Row>
          <Text color={ink} maxLines={1} style={{ fontSize: 15 }}>
            {c.says}
          </Text>
        </Box>
      ))}
      <Text color={soft} maxLines={2} style={{ fontSize: 12 }} modifiers={[padding(0, 8, 0, 0)]}>
        {`${s.coffees.length > 4 ? `and ${s.coffees.length - 4} more. ` : ""}${`${s.big} ${s.unit}`.trim()}, ${s.line}`}
      </Text>
    </Column>
  );
};

const count = (p: All<CountSays>, at: WidgetEnvironment) => {
  "widget";
  const now = Date.now();
  const all = p.turns.filter((t) => t.from <= now).at(-1)?.says ?? p.turns[0]?.says;
  const s = all ? (all.shops[all.last] ?? Object.values(all.shops)[0]) : undefined;
  const isDark = at.colorScheme === "dark";
  const ink = isDark ? "#F6F5F3" : "#15171A";
  const soft = isDark ? "#A2A7AD" : "#60656B";
  const ground = background(isDark ? "#1E2124" : "#FFFFFF");
  if (!s)
    return (
      <Column modifiers={[fillMaxSize(), ground, cornerRadius(24), paddingAll(16)]}>
        <Text color={ink} style={{ fontSize: 15, fontWeight: "700" }}>
          Open the app and sign in
        </Text>
      </Column>
    );
  return (
    <Column modifiers={[fillMaxSize(), ground, cornerRadius(24), paddingAll(16), openURL(s.opens)]}>
      <Box contentAlignment="centerEnd" modifiers={[fillMaxWidth()]}>
        <Row modifiers={[fillMaxWidth()]}>
          <Text color={ink} maxLines={1} style={{ fontSize: 12, fontWeight: "700" }}>
            {s.title}
          </Text>
        </Row>
        <Text color={soft} style={{ fontSize: 11 }}>
          {s.asOf}
        </Text>
      </Box>
      <Text color={ink} maxLines={1} style={{ fontSize: s.big.length > 4 ? 32 : 42 }}>
        {s.big}
      </Text>
      <Text color={soft} maxLines={3} style={{ fontSize: 12 }}>
        {s.line}
      </Text>
      <Text color={soft} maxLines={1} style={{ fontSize: 11 }} modifiers={[padding(0, 2, 0, 0)]}>
        {s.shop}
      </Text>
    </Column>
  );
};

const next = (p: All<NextSays>, at: WidgetEnvironment) => {
  "widget";
  const now = Date.now();
  const all = p.turns.filter((t) => t.from <= now).at(-1)?.says ?? p.turns[0]?.says;
  const s = all ? (all.shops[all.last] ?? Object.values(all.shops)[0]) : undefined;
  const isDark = at.colorScheme === "dark";
  const ink = isDark ? "#F6F5F3" : "#15171A";
  const soft = isDark ? "#A2A7AD" : "#60656B";
  const ground = background(isDark ? "#1E2124" : "#FFFFFF");
  if (!s)
    return (
      <Column modifiers={[fillMaxSize(), ground, cornerRadius(24), paddingAll(16)]}>
        <Text color={ink} style={{ fontSize: 15, fontWeight: "700" }}>
          Open the app and sign in
        </Text>
      </Column>
    );
  return (
    <Column modifiers={[fillMaxSize(), ground, cornerRadius(24), paddingAll(16), openURL(s.opens)]}>
      <Box contentAlignment="centerEnd" modifiers={[fillMaxWidth()]}>
        <Row modifiers={[fillMaxWidth()]}>
          <Text color={ink} maxLines={1} style={{ fontSize: 12, fontWeight: "700" }}>
            {s.title}
          </Text>
        </Row>
        <Text color={soft} style={{ fontSize: 11 }}>
          {s.asOf}
        </Text>
      </Box>
      {s.roasts.map((r) => (
        <Box
          key={`${r.day} ${r.date}`}
          contentAlignment="centerEnd"
          modifiers={[fillMaxWidth(), padding(0, 6, 0, 0)]}
        >
          <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
            <Text color={soft} style={{ fontSize: 13 }} modifiers={[width(34)]}>
              {r.day}
            </Text>
            <Text color={ink} style={{ fontSize: 20 }}>
              {r.date}
            </Text>
          </Row>
          <Text color={soft} maxLines={1} style={{ fontSize: 12 }}>
            {r.bags}
          </Text>
        </Box>
      ))}
      {s.line ? (
        <Text color={soft} style={{ fontSize: 13 }} modifiers={[padding(0, 6, 0, 0)]}>
          {s.line}
        </Text>
      ) : null}
      <Text color={soft} maxLines={1} style={{ fontSize: 11 }} modifiers={[padding(0, 4, 0, 0)]}>
        {s.shop}
      </Text>
    </Column>
  );
};

const RoastToday = createWidget<All<RoastSays>>("RoastToday", roast, { turns: [] });
const RoastPlan = createWidget<All<RoastSays>>("RoastPlan", plan, { turns: [] });
const OnTheShelf = createWidget<All<CountSays>>("OnTheShelf", count, { turns: [] });
const ThisWeek = createWidget<All<CountSays>>("ThisWeek", count, { turns: [] });
const NextRoasts = createWidget<All<NextSays>>("NextRoasts", next, { turns: [] });

export const widgets: Widgets = {
  roast: (turns) => {
    RoastToday.updateSnapshot(plain({ turns }));
    RoastPlan.updateSnapshot(plain({ turns }));
  },
  shelf: (turns) => OnTheShelf.updateSnapshot(plain({ turns })),
  week: (turns) => ThisWeek.updateSnapshot(plain({ turns })),
  next: (turns) => NextRoasts.updateSnapshot(plain({ turns })),
  // The package has no question for a widget on Android.
  shops: () => undefined,
};
