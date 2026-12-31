import { atMost } from "@eightblocks/phone/api/within";
import { Box, share } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { KeepInSight, useKeepInSight } from "@eightblocks/phone/kit/in-sight";
import { LONGEST_RING, Page, TOP_ROUND, transparent } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { On, T } from "@eightblocks/phone/kit/text";
import type { Field } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isBrowser, isIphone } from "@eightblocks/phone/look/os";
import type { Href } from "expo-router";
import { Children, Fragment, isValidElement, type ReactNode, useLayoutEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { useSpot } from "./beside";
import { ClockLine } from "./clock-line";
import { useRoom, useScale, useShape } from "./shape";

export interface PaneProps {
  readonly title?: string | undefined;
  readonly sub?: string | undefined;
  /** On a tablet something else in the place of the name: a number, a bag beside it. */
  readonly head?: ReactNode;
  /** It stands on the color of a coffee. */
  readonly field?: Field | undefined;
  readonly ground?: string | undefined;
  /** What to do here. On a phone one below the other at the bottom, on a tablet beside each other. */
  readonly footer?: ReactNode;
  /** A line below these buttons. */
  readonly under?: ReactNode;
  readonly right?: ReactNode;
  readonly leave?: "back" | "close";
  readonly home?: Href;
  readonly gap?: number;
  /** Fills the page if there is little on it. */
  readonly tall?: boolean;
  readonly onRefresh?: (() => Promise<unknown>) | undefined;
  /** On a tablet that lies it stands at the right, everywhere else below. */
  readonly aside?: ReactNode;
  /** There is much to read on it, so on a tablet that stands it has the whole page. */
  readonly long?: boolean;
  /** On a tablet it takes the whole width: a table, a calendar. */
  readonly wide?: boolean;
  /** Lies over the whole page, under everything else: a large bag. */
  readonly behind?: ReactNode;
  /** From edge to edge and under the bars: a coffee on its color. The page lies over the end of it with round corners. */
  readonly cover?: Cover | undefined;
  readonly children?: ReactNode;
}

export interface Cover {
  readonly shown: ReactNode;
  readonly height: number;
  readonly isDark: boolean;
}

/** So wide that nobody loses the line. */
const READABLE = 640;
const SIDE = 40;

/** A page of this app, written once: a page of its own on a phone, and on a tablet a part of the screen. */
export function Pane(props: PaneProps) {
  const spot = useSpot();
  if (!spot) return <OnPhone {...props} />;
  return <OnTablet {...props} />;
}

/** A plain sign brings its own room to the edge of an Android phone. A button with a ground needs as much as the page has. */
const inTheBar = (right: ReactNode): ReactNode =>
  !isIphone && isValidElement(right) && right.type === Button ? (
    <View style={{ paddingRight: 12 }}>{right}</View>
  ) : (
    right
  );

function OnPhone({
  title,
  sub,
  head,
  field,
  ground,
  footer,
  under,
  right,
  leave = "back",
  home = "/",
  gap = 16,
  tall,
  onRefresh,
  aside,
  behind,
  cover,
  children,
}: PaneProps) {
  return (
    <Page
      {...(cover
        ? { top: cover.shown, topHeight: cover.height, topIsDark: cover.isDark, topRound: true }
        : {})}
      title={title}
      sub={sub}
      field={field}
      ground={ground}
      leave={leave}
      home={home}
      right={inTheBar(right)}
      gap={gap}
      tall={tall ?? Boolean(behind)}
      onRefresh={onRefresh}
      footer={
        footer ? (
          <>
            {footer}
            {under}
          </>
        ) : undefined
      }
    >
      {behind}
      {head}
      {children}
      {aside}
    </Page>
  );
}

function OnTablet({
  title,
  sub,
  head,
  field,
  ground,
  footer,
  under,
  right,
  leave = "back",
  home,
  gap = 16,
  tall = false,
  onRefresh,
  aside,
  long = false,
  wide = false,
  behind,
  cover,
  children,
}: PaneProps) {
  const { c, large } = useLook();
  const spot = useSpot();
  const takeAll = spot?.takeAll;
  useLayoutEffect(() => {
    if (!long || !takeAll) return;
    takeAll(true);
    return () => takeAll(false);
  }, [long, takeAll]);
  const room = useRoom();
  const shape = useShape();
  const scale = useScale();
  const back = useBack(home);
  const [below, setBelow] = useState(0);
  const [high, setHigh] = useState({ page: 0, words: 0 });
  const [isBusy, setIsBusy] = useState(false);
  const isFull = spot?.how === "full";
  const page = ground ?? field?.field ?? c.page;
  const goes = spot ? spot.leave : back;
  const sight = useKeepInSight({ above: room.top, below: footer ? below : 0 });
  const isTwo = Boolean(aside) && shape === "wide";
  const side = SIDE * scale;
  /** Beside its list the left bar of Android is the list's. */
  const left = side + (isFull || shape === "upright" ? room.left : 0);
  const most = wide || isTwo ? undefined : READABLE;
  /** Nothing goes on below the buttons, so what stands behind the page may be seen there. */
  const isAll = Boolean(behind) && high.words <= high.page + 1;
  /** Without a name and without a way back they stand in the corner, and what is below them begins at the top. */
  const inCorner = !title && !head && !goes && right;
  const leaves = goes ? (
    <Round
      icon={leave === "close" ? "close" : isIphone ? "back" : "backArrow"}
      label={leave === "close" ? "Close" : "Back"}
      onPress={goes}
      ground="fill"
    />
  ) : null;
  const name =
    title || head || (goes && !cover) || (right && !inCorner) ? (
      // In very large letters what stands beside the name goes below it, if the name gets too narrow.
      <Box row wrap={large} at="start" gap={14}>
        {cover ? null : leaves}
        <Box flex gap={4} pt={head ? 0 : 2} style={large ? { minWidth: 260 } : {}}>
          {head}
          {title ? (
            <T
              k="h1"
              // Half a screen, or a line with buttons in it, has no room for a long word in very large letters.
              maxFontSizeMultiplier={isTwo || right ? 1.2 : 1.6}
              style={{
                fontSize: 40 * scale,
                lineHeight: 45 * scale,
                letterSpacing: byOs(-0.026, -0.01) * 40 * scale,
              }}
            >
              {title}
            </T>
          ) : null}
          {sub ? (
            <T k="body" tone="soft">
              {sub}
            </T>
          ) : null}
        </Box>
        {right ? (
          <Box row gap={10}>
            {right}
          </Box>
        ) : null}
      </Box>
    ) : null;
  const refresh = async () => {
    setIsBusy(true);
    await atMost(LONGEST_RING, async () => onRefresh?.());
    setIsBusy(false);
  };
  return (
    <On field={field ?? null}>
      <View style={{ flex: 1, backgroundColor: page, overflow: "hidden" }}>
        {behind}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "web" ? undefined : "padding"}>
          <KeepInSight value={sight.bring}>
            <ScrollView
              ref={sight.scroll}
              innerViewRef={sight.page}
              onLayout={(e) => {
                sight.onLayout(e);
                const { height } = e.nativeEvent.layout;
                setHigh((h) => (h.page === height ? h : { ...h, page: height }));
              }}
              onContentSizeChange={(_, height) =>
                setHigh((h) => (h.words === height ? h : { ...h, words: height }))
              }
              onScroll={(e) => sight.onMove(e.nativeEvent.contentOffset.y)}
              scrollEventThrottle={32}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={isBrowser ? "none" : "on-drag"}
              contentInsetAdjustmentBehavior="never"
              showsVerticalScrollIndicator={false}
              {...(onRefresh
                ? {
                    refreshControl: (
                      <RefreshControl
                        refreshing={isBusy}
                        onRefresh={() => void refresh()}
                        progressViewOffset={room.top}
                        tintColor={field?.ink ?? c.soft}
                        colors={[c.blue]}
                      />
                    ),
                  }
                : {})}
              contentContainerStyle={{
                flexGrow: 1,
                paddingBottom: footer ? below : room.bottom + 10,
                ...(cover
                  ? {}
                  : {
                      paddingTop: shape === "upright" && !isFull ? room.top + 4 : room.top + 10,
                      paddingLeft: left,
                      paddingRight: side,
                    }),
              }}
            >
              {cover?.shown}
              <Box
                row={isTwo}
                {...(isTwo ? { at: "stretch" as const } : {})}
                gap={isTwo ? 32 * scale : gap}
                style={{
                  ...(tall || isTwo ? { flexGrow: 1 } : {}),
                  ...(cover
                    ? {
                        marginTop: -TOP_ROUND,
                        borderTopLeftRadius: TOP_ROUND,
                        borderTopRightRadius: TOP_ROUND,
                        backgroundColor: page,
                        paddingTop: 26,
                        paddingLeft: left,
                        paddingRight: side,
                      }
                    : {}),
                }}
              >
                <Box
                  gap={gap}
                  style={{
                    ...(isTwo ? share() : {}),
                    ...(most ? { maxWidth: most, width: "100%" } : {}),
                    ...(tall ? { flexGrow: 1 } : {}),
                  }}
                >
                  {name}
                  {children}
                </Box>
                {aside ? (
                  <Box gap={gap} style={isTwo ? share(0.82) : most ? { maxWidth: most, width: "100%" } : {}}>
                    {aside}
                  </Box>
                ) : null}
              </Box>
            </ScrollView>
          </KeepInSight>
          {footer ? (
            <View
              onLayout={(e) => setBelow(e.nativeEvent.layout.height)}
              style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
            >
              <Box
                gap={10}
                pt={24}
                pb={room.bottom + 8}
                style={{
                  paddingLeft: left,
                  paddingRight: side,
                  ...(isAll
                    ? {}
                    : {
                        backgroundImage: `linear-gradient(to bottom, ${transparent(page)} 0px, ${page} 22px)`,
                      }),
                }}
              >
                <Beside>{footer}</Beside>
                {under}
              </Box>
            </View>
          ) : null}
        </KeyboardAvoidingView>
        {cover && leaves ? (
          <On field={null}>
            <View
              style={{
                position: "absolute",
                top: room.top + 4,
                left,
                // It stays there while the page moves up, so it needs a ground that both the coffee and the page can have below them.
                ...(isIphone ? {} : { borderRadius: 24, backgroundColor: c.card }),
              }}
            >
              {leaves}
            </View>
          </On>
        ) : null}
        <ClockLine ground={cover ? (cover.isDark ? "#000000" : "#FFFFFF") : page} />
        {inCorner ? (
          <Box row gap={10} style={{ position: "absolute", top: room.top + 4, right: side }}>
            {right}
          </Box>
        ) : null}
      </View>
    </On>
  );
}

/** Smaller buttons below the one that counts. They share the width of a phone, and on a tablet each is as wide as its words. */
export function useSmaller(): { readonly small: true } & (
  | { readonly flex: true }
  | { readonly narrow: true }
) {
  const isPhone = useShape() === "phone";
  return isPhone ? { small: true, flex: true } : { small: true, narrow: true };
}

/** Also what stands in <>…</>. */
const flat = (children: ReactNode): ReactNode[] =>
  Children.toArray(children).flatMap((one) =>
    isValidElement<{ children?: ReactNode }>(one) && one.type === Fragment ? flat(one.props.children) : [one],
  );
/** Buttons beside each other, the first one a little wider. */
export function Beside({ children }: { readonly children: ReactNode }) {
  const all = flat(children);
  // What went wrong stands above them, over the whole width.
  const isWrong = (one: ReactNode) => isValidElement(one) && one.type === Wrong;
  return (
    <Box row gap={10} wrap>
      {all.filter(isWrong).map((one) => (
        <View key="wrong" style={{ width: "100%" }}>
          {one}
        </View>
      ))}
      {all
        .filter((one) => !isWrong(one))
        .map((one, i) => (
          <View key={(one as { key?: string }).key ?? String(i)} style={{ minWidth: i === 0 ? 236 : 150 }}>
            {one}
          </View>
        ))}
    </Box>
  );
}
