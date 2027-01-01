import type { Href } from "expo-router";
import { type ReactNode, type Ref, useImperativeHandle, useState } from "react";
import {
  KeyboardAvoidingView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { atMost } from "../api/within";
import type { Field } from "../look/colors";
import { PAGE_WIDTH, useLook } from "../look/look";
import { byOs, isBrowser, isIphone } from "../look/os";
import { Box } from "./box";
import { useBack } from "./go";
import { KeepInSight, useKeepInSight } from "./in-sight";
import { Press } from "./press";
import { Round } from "./round";
import { Signs } from "./signs";
import { On, T } from "./text";
import { useWhose } from "./whose";

/** Left and right of everything. */
export const GUTTER = byOs(20, 16);
const BAR = byOs(52, 64);
/** So far a page lies over the picture above it. */
export const TOP_ROUND = byOs(34, 28);
/** The signs of Android have no ground of their own. On a dark picture they are white, on a light one dark, also at night. */
const ON_DARK: Field = { field: "#0E0F11", ink: "#FFFFFF", soft: "#FFFFFF" };
const ON_LIGHT: Field = { field: "#FFFFFF", ink: "#15171A", soft: "#15171A" };
/** The first page of a tab has its name in the bar on Android. */
const TAB_BAR = byOs(52, 76);
/** So much the tabs at the bottom take, on both phones. A button that stays stands above them. */
const ABOVE_THE_TABS = byOs(80, 87);

/** Without a signal a list waits until there is one. The ring above it does not turn as long as that: a line says why nothing comes. */
export const LONGEST_RING = 8_000;

export interface PageProps {
  readonly title?: string | undefined;
  readonly sub?: string | undefined;
  /** What the line below the name opens, like another area. */
  readonly subTo?: Href;
  /** "back" by itself. A page that lies over another one is closed. The first page of a tab has neither. */
  readonly leave?: "back" | "close" | "none";
  /** Where "back" leads if somebody came straight here. */
  readonly home?: Href;
  readonly onLeave?: () => void;
  /** Signs at the right of the bar. */
  readonly right?: ReactNode;
  /** At the end of the large name: one more of what the page lists. */
  readonly more?: ReactNode;
  /** At the left of the bar, in the place of "back". Then a large name stands below it on both phones. */
  readonly left?: ReactNode;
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
export function Page(props: PageProps) {
  const { title, leave = "back", home, right, left, field, ground, footer, onRefresh, onEnd } = props;
  const { isTab = false, top, topHeight = 100, topIsDark = false, topRound = false, wide = false } = props;
  const { c, dark, width } = useLook();
  const insets = useSafeAreaInsets();
  const back = useBack(home);
  const [y, setY] = useState(0);
  const [below, setBelow] = useState(0);
  /** How high the large name is: one line, or three. */
  const [nameHeight, setNameHeight] = useState(40);
  const page = ground ?? field?.field ?? c.page;
  const bar = isTab ? TAB_BAR : BAR;
  /** The bar still lies over the picture. In large letters the words on it make it higher than it was drawn. */
  const [topIs, setTopIs] = useState(0);
  const topEnds = topIs > 0 ? topIs - (topRound ? TOP_ROUND : 0) : topHeight;
  const isOver = top !== undefined && y < topEnds - insets.top - bar;
  const isDarkGround = isOver ? topIsDark : field ? field.ink === "#FFFFFF" : dark;
  const side = Math.max(GUTTER, (width - (wide ? 1100 : PAGE_WIDTH)) / 2);
  /** What the buttons at the bottom keep free below them. With a keyboard there is none of the phone's own line there. */
  const lowest = isTab ? insets.bottom + ABOVE_THE_TABS : Math.max(insets.bottom, 14) + 2;
  const sight = useKeepInSight({ above: insets.top + bar, below: footer ? below : 0 });
  useImperativeHandle(props.scroll, () => sight.scroll.current as ScrollViewInstance);
  /** Nothing stands in the bar, so the words begin where it would be. */
  const hasBar = isTab || leave !== "none" || right !== undefined;
  const isNameInBar = isTab && !isIphone && !left;
  const size = isTab ? "tab" : hasBar ? "h1" : "hero";
  const ring = useRefresh(onRefresh, { top: insets.top + bar, color: field?.ink });

  const onScroll = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    setY(e.contentOffset.y);
    sight.onMove(e.contentOffset.y);
    if (onEnd && e.contentOffset.y + e.layoutMeasurement.height > e.contentSize.height - 600) onEnd();
  };
  const startsAt = insets.top + (hasBar ? bar + (isNameInBar ? 8 : 4) : 34);

  return (
    <On field={field ?? null}>
      <View style={{ flex: 1, backgroundColor: page }}>
        <Signs white={isDarkGround} />
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "web" ? undefined : "padding"}
          keyboardVerticalOffset={footer ? 8 - lowest : 0}
        >
          {/* The buttons hold on to this one, which gets shorter. The one around it keeps its height. */}
          <View style={{ flex: 1 }}>
            <KeepInSight value={sight.bring}>
              <ScrollView
                ref={sight.scroll}
                innerViewRef={sight.page}
                onLayout={sight.onLayout}
                onScroll={onScroll}
                scrollEventThrottle={32}
                keyboardShouldPersistTaps="handled"
                // A browser would take each move of the page for a finger, also its own.
                keyboardDismissMode={isBrowser ? "none" : isIphone ? "interactive" : "on-drag"}
                contentInsetAdjustmentBehavior="never"
                showsVerticalScrollIndicator={false}
                {...ring}
                contentContainerStyle={{
                  flexGrow: 1,
                  paddingBottom: footer ? below : insets.bottom + (isTab ? 100 : 12),
                }}
              >
                {top ? <View onLayout={(e) => setTopIs(e.nativeEvent.layout.height)}>{top}</View> : null}
                <Box
                  gap={props.gap ?? 22}
                  style={{
                    paddingTop: top ? 22 : startsAt,
                    paddingHorizontal: side,
                    ...(topRound ? roundOver(page) : {}),
                    ...(props.tall ? { flexGrow: 1 } : {}),
                  }}
                >
                  {title !== undefined && !isNameInBar ? (
                    <LargeName {...props} size={size} onHeight={setNameHeight} />
                  ) : null}
                  {props.children}
                </Box>
              </ScrollView>
            </KeepInSight>
            {footer ? (
              <Bottom page={page} side={side} lowest={lowest} onHeight={setBelow}>
                {footer}
              </Bottom>
            ) : null}
          </View>
        </KeyboardAvoidingView>

        <On field={!isIphone && isOver ? (topIsDark ? ON_DARK : ON_LIGHT) : (field ?? null)}>
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              paddingTop: insets.top,
              ...(isOver ? {} : topGround(page, insets.top + (hasBar ? byOs(bar + 6, bar) : byOs(20, 0)))),
            }}
          >
            {/* Without a bar there is only the ground below the clock of the phone. More would lie over the first words. */}
            {hasBar ? (
              <Bar
                height={bar}
                leave={leave}
                onLeave={props.onLeave ?? back}
                left={left}
                startsWithName={isNameInBar}
                right={right}
              >
                {isNameInBar ? (
                  <>
                    <Name size={size}>{title}</Name>
                    <Sub {...props} isInBar />
                  </>
                ) : (
                  // The name went out of the page and stands in the bar now.
                  <InTheBar
                    title={y > nameHeight + (isIphone ? 4 : 0) ? title : undefined}
                    isBelow={leave !== "none"}
                  />
                )}
              </Bar>
            ) : null}
          </View>
        </On>
      </View>
    </On>
  );
}

/** The ring that turns while the page is pulled down. */
export function useRefresh(
  onRefresh: PageProps["onRefresh"],
  at: { readonly top: number; readonly color: string | undefined },
) {
  const { c } = useLook();
  const [busy, setBusy] = useState(false);
  if (!onRefresh) return {};
  const refresh = async () => {
    setBusy(true);
    await atMost(LONGEST_RING, async () => onRefresh());
    setBusy(false);
  };
  return {
    refreshControl: (
      <RefreshControl
        refreshing={busy}
        onRefresh={() => void refresh()}
        progressViewOffset={at.top}
        tintColor={at.color ?? c.soft}
        colors={[c.blue]}
      />
    ),
  };
}

/** The page lies over the end of the picture above it. */
const roundOver = (page: string): ViewStyle => ({
  marginTop: -TOP_ROUND,
  borderTopLeftRadius: TOP_ROUND,
  borderTopRightRadius: TOP_ROUND,
  backgroundColor: page,
});

const Name = ({ size, children }: { readonly size: "tab" | "h1" | "hero"; readonly children: ReactNode }) => (
  <T k={size} accessibilityRole="header" style={{ flexShrink: 1 }}>
    {children}
  </T>
);
function Sub({ sub, subTo, isInBar = false }: PageProps & { readonly isInBar?: boolean }) {
  if (!sub) return null;
  const line = isInBar ? (
    <T k="note" tone="soft" lines={1}>
      {sub}
    </T>
  ) : (
    <T tone="soft">{sub}</T>
  );
  if (!subTo) return line;
  return (
    <Press to={subTo} style={{ alignSelf: "flex-start", paddingVertical: 8, marginVertical: -8 }}>
      {line}
    </Press>
  );
}
function LargeName({
  size,
  onHeight,
  ...page
}: PageProps & { readonly size: "tab" | "h1" | "hero"; readonly onHeight: (height: number) => void }) {
  const name = <Name size={size}>{page.title}</Name>;
  return (
    <Box gap={6} pt={isIphone ? 0 : 8} onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
      {page.more ? (
        <Box row spread="between" gap={12}>
          {name}
          {page.more}
        </Box>
      ) : (
        name
      )}
      <Sub {...page} />
    </Box>
  );
}

/** What stays at the bottom while the rest moves. */
function Bottom(p: {
  readonly page: string;
  readonly side: number;
  readonly lowest: number;
  readonly onHeight: (height: number) => void;
  readonly children: ReactNode;
}) {
  return (
    <View
      onLayout={(e) => p.onHeight(e.nativeEvent.layout.height)}
      style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
    >
      <Box
        gap={10}
        pt={18}
        style={{
          paddingHorizontal: p.side,
          paddingBottom: p.lowest,
          backgroundImage: `linear-gradient(to bottom, ${transparent(p.page)} 0px, ${p.page} 16px)`,
        }}
      >
        {p.children}
      </Box>
    </View>
  );
}

function Bar(p: {
  readonly height: number;
  readonly leave: "back" | "close" | "none";
  readonly onLeave: () => void;
  /** In the place of "back". */
  readonly left: ReactNode;
  readonly startsWithName: boolean;
  readonly right: ReactNode;
  readonly children: ReactNode;
}) {
  const isClosed = p.leave === "close";
  const away = (
    <Round
      icon={isClosed ? "close" : isIphone ? "back" : "backArrow"}
      label={isClosed ? "Close" : "Back"}
      onPress={p.onLeave}
    />
  );
  return (
    <Box
      row
      gap={isIphone ? 10 : 4}
      spread="between"
      pointerEvents="box-none"
      style={{
        minHeight: p.height,
        paddingLeft: isIphone || p.leave === "none" ? 16 : 4,
        paddingRight: isIphone ? 16 : 4,
      }}
    >
      {p.left ?? (p.leave !== "none" ? away : p.startsWithName ? null : <Box w={44} />)}
      <Box flex>{p.children}</Box>
      <Box row gap={isIphone ? 10 : 0} spread="end" style={{ minWidth: 44 }}>
        {p.right}
      </Box>
    </Box>
  );
}
/** The name of the page once more, which a screen reader knows already. Or whose page it is. */
function InTheBar({ title, isBelow }: { readonly title: string | undefined; readonly isBelow: boolean }) {
  const { large } = useLook();
  const whose = useWhose();
  if (title !== undefined)
    return (
      <T k="row" w={600} center={isIphone} lines={1} aria-hidden style={{ opacity: large ? 0 : 1 }}>
        {title.replace("\n", " ")}
      </T>
    );
  return whose && isBelow ? (
    <T k="small" w={600} tone="soft" center={isIphone} lines={1}>
      {whose}
    </T>
  ) : null;
}

/** What lies below the signs at the top, so that no word runs through them. On an iPhone the words fade away below the clock. */
export const topGround = (page: string, height: number): ViewStyle =>
  isIphone
    ? { height, backgroundImage: `linear-gradient(to bottom, ${page} 45%, ${transparent(page)})` }
    : { minHeight: height, backgroundColor: page };

/** The same color, but nothing of it. "transparent" is black without its strength, and a line of gray would show in between. */
export function transparent(color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return "transparent";
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},0)`;
}
