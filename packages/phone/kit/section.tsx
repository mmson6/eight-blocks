import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { PAGE_WIDTH, useLook } from "../look/look";
import { byOs } from "../look/os";
import { Box } from "./box";
import { GUTTER } from "./page";
import { Press } from "./press";
import { T } from "./text";

/** A name and what stands under it, with a way to all of it. */
export function Section({
  title,
  sub,
  all,
  allSays = "See all",
  onAll,
  children,
}: {
  readonly title: string;
  readonly sub?: string | undefined;
  readonly all?: Href | undefined;
  readonly allSays?: string;
  readonly onAll?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const { large } = useLook();
  return (
    <Box gap={12}>
      <Box row={!large} spread="between" gap={large ? 8 : 12} at={large ? "start" : "end"}>
        <Box flex={!large}>
          <T k="h2">{title}</T>
          {sub ? (
            <T k="small" tone="soft">
              {sub}
            </T>
          ) : null}
        </Box>
        {all || onAll ? (
          <Press
            to={all}
            onPress={onAll}
            label={`${allSays}: ${title}`}
            style={{ minHeight: 44, justifyContent: "center", marginVertical: -8 }}
          >
            <T tone="link" w={byOs(400, 500)}>
              {allSays}
            </T>
          </Press>
        ) : null}
      </Box>
      {children}
    </Box>
  );
}

/** Cards beside each other that go past the edge of the phone. */
export function Strip({
  children,
  gap = 12,
  snap,
}: {
  readonly children: ReactNode;
  readonly gap?: number;
  readonly snap?: number;
}) {
  const { width, wide } = useLook();
  const side = wide ? Math.max(GUTTER, (width - PAGE_WIDTH) / 2) : GUTTER;
  return (
    <View style={{ marginHorizontal: -side }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        {...(snap ? { snapToInterval: snap + gap, decelerationRate: "fast" as const } : {})}
        contentContainerStyle={{ gap, paddingHorizontal: side }}
      >
        {children}
      </ScrollView>
    </View>
  );
}
