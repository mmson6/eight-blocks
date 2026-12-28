import type { Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, type Ref, useState } from "react";
import {
  KeyboardAvoidingView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Field } from "../look/colors";
import { PAGE_WIDTH, useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { Box } from "./box";
import { useBack } from "./go";
import { Round } from "./round";
import { On, T } from "./text";

/** Left and right of everything. */
export const GUTTER = byOs(20, 16);
const BAR = byOs(52, 64);
/** So far a page lies over the picture above it. */
export const TOP_ROUND = byOs(34, 28);
/** The first page of a tab has its name in the bar on Android. */
const TAB_BAR = byOs(52, 76);

export interface PageProps {
  readonly title?: string | undefined;
  readonly sub?: string | undefined;
  /** "back" by itself. A page that lies over another one is closed. The first page of a tab has neither. */
  readonly leave?: "back" | "close" | "none";
  /** Where "back" leads if somebody came straight here. */
  readonly home?: Href;
  readonly onLeave?: () => void;
  /** Signs at the right of the bar. */
  readonly right?: ReactNode;
  /** The whole page stands on the color of a coffee. */
  readonly field?: Field | undefined;
  readonly ground?: string | undefined;
  /** Stays at the bottom while the rest moves. */
  readonly footer?: ReactNode;
  readonly onRefresh?: (() => Promise<unknown>) | undefined;
  /** The bars of a tab lie over the end of the page. */
  readonly isTab?: boolean;
  readonly gap?: number;
  /** Reaches from edge to edge and under the bar: a map, a large picture. */
  readonly top?: ReactNode;
  /** How high that is, so the bar gets its own ground only below it, and whether it is dark. */
  readonly topHeight?: number;
  readonly topIsDark?: boolean;
  /** The page lies over the end of it with round corners. */
  readonly topRound?: boolean;
  readonly scroll?: Ref<ScrollViewInstance> | undefined;
  readonly onEnd?: (() => void) | undefined;
  readonly children?: ReactNode;
  /** Fills the page if there is little on it, so a button can stand at the bottom. */
  readonly tall?: boolean;
  /** As wide as the window on a tablet: lists in columns. */
  readonly wide?: boolean;
}

/** One page: a bar that floats, a large name, and everything below each other. */
export function Page({
  title,
  sub,
  leave = "back",
  home,
  onLeave,
  right,
  field,
  ground,
  footer,
  onRefresh,
  isTab = false,
  gap = 22,
  top,
  topHeight = 100,
  topIsDark = false,
  topRound = false,
  scroll,
  onEnd,
  children,
  tall = false,
  wide = false,
}: PageProps) {
  const { c, dark, large, width } = useLook();
  const insets = useSafeAreaInsets();
  const back = useBack(home);
  const [y, setY] = useState(0);
  const [busy, setBusy] = useState(false);
  const [below, setBelow] = useState(0);
  /** How high the large name is: one line, or three. */
  const [nameHeight, setNameHeight] = useState(40);
  const page = ground ?? field?.field ?? c.page;
  const bar = isTab ? TAB_BAR : BAR;
  /** The bar still lies over the picture. */
  const isOver = top !== undefined && y < topHeight - insets.top - bar;
  const isDarkGround = isOver ? topIsDark : field ? field.ink === "#FFFFFF" : dark;
  const most = wide ? 1100 : PAGE_WIDTH;
  const side = Math.max(GUTTER, (width - most) / 2);
  /** Nothing stands in the bar, so the words begin where it would be. */
  const hasBar = isTab || leave !== "none" || right !== undefined;
  /** The name went out of the page and stands in the bar now. */
  const isUnder = title !== undefined && y > nameHeight + (isIphone ? 4 : 0);

  const refresh = async () => {
    setBusy(true);
    try {
      await onRefresh?.();
    } finally {
      setBusy(false);
    }
  };
  const onScroll = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    setY(e.contentOffset.y);
    if (onEnd && e.contentOffset.y + e.layoutMeasurement.height > e.contentSize.height - 600) onEnd();
  };
  const name = (
    <T k={isTab ? "tab" : hasBar ? "h1" : "hero"} accessibilityRole="header" style={{ flexShrink: 1 }}>
      {title}
    </T>
  );
  const isNameInBar = isTab && !isIphone;

  return (
    <On field={field ?? null}>
      <View style={{ flex: 1, backgroundColor: page }}>
        <StatusBar style={isDarkGround ? "light" : "dark"} />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "web" ? undefined : "padding"}>
          <ScrollView
            ref={scroll}
            onScroll={onScroll}
            scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={isIphone ? "interactive" : "on-drag"}
            contentInsetAdjustmentBehavior="never"
            showsVerticalScrollIndicator={false}
            {...(onRefresh
              ? {
                  refreshControl: (
                    <RefreshControl
                      refreshing={busy}
                      onRefresh={() => void refresh()}
                      progressViewOffset={insets.top + bar}
                      tintColor={field?.ink ?? c.soft}
                      colors={[c.blue]}
                    />
                  ),
                }
              : {})}
            contentContainerStyle={{
              flexGrow: 1,
              paddingBottom: footer ? below : insets.bottom + (isTab ? 100 : 12),
            }}
          >
            {top}
            <Box
              gap={gap}
              style={{
                paddingTop: top ? 22 : insets.top + (hasBar ? bar + (isNameInBar ? 8 : 4) : 34),
                paddingHorizontal: side,
                ...(topRound
                  ? {
                      marginTop: -TOP_ROUND,
                      borderTopLeftRadius: TOP_ROUND,
                      borderTopRightRadius: TOP_ROUND,
                      backgroundColor: page,
                    }
                  : {}),
                ...(tall ? { flexGrow: 1 } : {}),
              }}
            >
              {title !== undefined && !isNameInBar ? (
                <Box
                  gap={2}
                  pt={isIphone ? 0 : 8}
                  onLayout={(e) => setNameHeight(e.nativeEvent.layout.height)}
                >
                  {name}
                  {sub ? <T tone="soft">{sub}</T> : null}
                </Box>
              ) : null}
              {children}
            </Box>
          </ScrollView>
          {footer ? (
            <View
              onLayout={(e) => setBelow(e.nativeEvent.layout.height)}
              style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
            >
              <Box
                gap={10}
                pt={18}
                style={{
                  paddingHorizontal: side,
                  paddingBottom: Math.max(insets.bottom, 14) + 2,
                  backgroundImage: `linear-gradient(to top, ${page} 72%, ${transparent(page)})`,
                }}
              >
                {footer}
              </Box>
            </View>
          ) : null}
        </KeyboardAvoidingView>

        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            paddingTop: insets.top,
            ...(isIphone
              ? isOver
                ? {}
                : {
                    height: insets.top + bar + 6,
                    backgroundImage: `linear-gradient(to bottom, ${page} 45%, ${transparent(page)})`,
                  }
              : { backgroundColor: isOver ? "transparent" : page }),
          }}
        >
          <Box
            row
            gap={isIphone ? 10 : 4}
            spread="between"
            pointerEvents="box-none"
            style={{
              minHeight: bar,
              paddingLeft: isIphone ? 16 : leave === "none" ? 16 : 4,
              paddingRight: isIphone ? 16 : 4,
            }}
          >
            {leave === "none" ? (
              isNameInBar ? null : (
                <Box w={44} />
              )
            ) : (
              <Round
                icon={leave === "close" ? "close" : isIphone ? "back" : "backArrow"}
                label={leave === "close" ? "Close" : "Back"}
                onPress={onLeave ?? back}
              />
            )}
            {isNameInBar ? (
              <Box flex>
                {name}
                {sub ? (
                  <T k="note" tone="soft" lines={1}>
                    {sub}
                  </T>
                ) : null}
              </Box>
            ) : (
              <Box flex style={{ opacity: isUnder && !large ? 1 : 0 }} aria-hidden>
                <T k="row" w={600} center={isIphone} lines={1}>
                  {isUnder ? title.replace("\n", " ") : ""}
                </T>
              </Box>
            )}
            <Box row gap={isIphone ? 10 : 0} spread="end" style={{ minWidth: 44 }}>
              {right}
            </Box>
          </Box>
        </View>
      </View>
    </On>
  );
}

/** The same color, but nothing of it. "transparent" is black without its strength, and a line of gray would show in between. */
export function transparent(color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return "transparent";
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},0)`;
}
