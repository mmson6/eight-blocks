import { plain } from "@eightblocks/phone/platform/plain";
import { Box, Column, Image, LinearProgressIndicator, Row, Spacer, Text } from "@expo/ui/jetpack-compose";
import {
  background,
  cornerRadius,
  fillMaxHeight,
  fillMaxSize,
  fillMaxWidth,
  height,
  openURL,
  padding,
  paddingAll,
  width,
} from "@expo/ui/jetpack-compose/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { CardSays, ShelfSays, Turn } from "./turns";
import type { Widgets } from "./widgets.types";

// On the home screen of an Android phone (App 9.7, 9.8). It has no list of what comes later. So the widget gets all of it, and takes what is
// true now each time the phone draws it. Our own part wakes it at these moments (modules/lock-screen).

interface All<S> {
  readonly turns: readonly Turn<S>[];
}

const card = (p: All<CardSays>, at: WidgetEnvironment) => {
  "widget";
  const now = Date.now();
  const s = p.turns.filter((t) => t.from <= now).at(-1)?.says ?? p.turns[0]?.says;
  if (!s) {
    const isDark = at.colorScheme === "dark";
    return (
      <Column
        modifiers={[
          fillMaxSize(),
          background(isDark ? "#1E2124" : "#FFFFFF"),
          cornerRadius(24),
          paddingAll(16),
          openURL("eightblocks://open/"),
        ]}
      >
        <Text color={isDark ? "#F6F5F3" : "#15171A"} style={{ fontSize: 15, fontWeight: "700" }}>
          Open the app once
        </Text>
      </Column>
    );
  }
  return (
    <Box
      contentAlignment="bottomEnd"
      modifiers={[fillMaxSize(), background(s.ground), cornerRadius(24), openURL(s.opens)]}
    >
      {s.bag ? (
        <Image
          source={{ uri: s.bag }}
          contentScale="fit"
          contentDescription=""
          modifiers={[width(72), height(112), padding(0, 0, 8, 0)]}
        />
      ) : null}
      <Column modifiers={[fillMaxSize(), paddingAll(16)]}>
        <Text color={s.ink} maxLines={2} style={{ fontSize: 15, fontWeight: "700" }}>
          {s.title}
        </Text>
        {s.day ? (
          <Text color={s.ink} maxLines={1} style={{ fontSize: 50 }}>
            {s.day}
          </Text>
        ) : null}
        <Text
          color={s.soft}
          maxLines={3}
          style={{ fontSize: 13 }}
          modifiers={[padding(0, 0, s.bag ? 64 : 0, 0)]}
        >
          {s.line}
        </Text>
      </Column>
    </Box>
  );
};

const shelf = (p: All<ShelfSays>, at: WidgetEnvironment) => {
  "widget";
  const now = Date.now();
  const s = p.turns.filter((t) => t.from <= now).at(-1)?.says ??
    p.turns[0]?.says ?? {
      title: "Open the app once",
      line: "Then your bags stand here",
      bags: [],
      opens: "eightblocks://open/shelf",
    };
  const isDark = at.colorScheme === "dark";
  const ink = isDark ? "#F6F5F3" : "#15171A";
  const soft = isDark ? "#A2A7AD" : "#60656B";
  return (
    <Column
      modifiers={[
        fillMaxSize(),
        background(isDark ? "#1E2124" : "#FFFFFF"),
        cornerRadius(24),
        paddingAll(16),
        openURL(s.opens),
      ]}
    >
      <Text color={ink} style={{ fontSize: 15, fontWeight: "700" }}>
        {s.title}
      </Text>
      {s.bags.slice(0, 2).map((b) => (
        <Column key={`${b.name} ${b.days}`} modifiers={[fillMaxWidth(), padding(0, 10, 0, 0)]}>
          <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
            <Text color={ink} style={{ fontSize: 24 }}>
              {b.days}
            </Text>
            <Spacer modifiers={[width(10)]} />
            <Column modifiers={[fillMaxHeight()]}>
              <Text color={ink} maxLines={1} style={{ fontSize: 14, fontWeight: "700" }}>
                {b.name}
              </Text>
              <Text color={soft} maxLines={1} style={{ fontSize: 12 }}>
                {b.state}
              </Text>
            </Column>
          </Row>
          <LinearProgressIndicator
            progress={b.part}
            color={b.color}
            trackColor={isDark ? "#FFFFFF24" : "#15171A1C"}
            modifiers={[fillMaxWidth(), height(6)]}
          />
        </Column>
      ))}
      {s.bags.length === 0 ? (
        <Text color={soft} style={{ fontSize: 14 }} modifiers={[padding(0, 8, 0, 0)]}>
          {s.line}
        </Text>
      ) : null}
    </Column>
  );
};

const NextPickup = createWidget<All<CardSays>>("NextPickup", card, { turns: [] });
const NextRoast = createWidget<All<CardSays>>("NextRoast", card, { turns: [] });
const AtHome = createWidget<All<ShelfSays>>("AtHome", shelf, { turns: [] });

export const widgets: Widgets = {
  pickup: (turns) => NextPickup.updateSnapshot(plain({ turns })),
  roast: (turns) => NextRoast.updateSnapshot(plain({ turns })),
  shelf: (turns) => AtHome.updateSnapshot(plain({ turns })),
};
