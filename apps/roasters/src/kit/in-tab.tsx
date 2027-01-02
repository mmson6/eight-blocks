import { Box } from "@eightblocks/phone/kit/box";
import { OpensItself } from "@eightblocks/phone/kit/go";
import { useLook } from "@eightblocks/phone/look/look";
import { isIphone } from "@eightblocks/phone/look/os";
import { Broken } from "@eightblocks/phone/screens/broken";
import { Children, type ReactNode, type Ref, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";

import { SaysNoSignal } from "../shop/no-signal";
import { closeLast, closeThis, type Spot, SpotIs, useOpenIn, useOpensBeside } from "./beside";
import { paneOf } from "./registry";
import { useRoom, useShape } from "./shape";
import type { TabInfo } from "./tabs";

/** So wide is a list at the left. Its words keep their size on a smaller tablet, so it gives way last. */
export const useListWidth = (): number => {
  const { width } = useLook();
  return width >= 1100 ? 404 : 372;
};

/** So much of a tablet that stands has what is chosen. */
export const STAGE = 0.53;

/** A list and what is chosen in it: beside each other, or on a tablet that stands what is chosen on top. */
export function Split({
  list,
  isWhole = false,
  children,
}: {
  readonly list: ReactNode;
  /** On a tablet that stands: only what is chosen. */
  readonly isWhole?: boolean;
  readonly children: ReactNode;
}) {
  const { height } = useLook();
  const shape = useShape();
  const wide = useListWidth();
  if (shape === "wide")
    return (
      <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={{ width: wide + (isIphone ? 0 : 92) }}>{list}</View>
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      <View style={{ height: isWhole ? "100%" : height * STAGE }}>{children}</View>
      {isWhole ? null : <View style={{ flex: 1 }}>{list}</View>}
    </View>
  );
}

/** Cards of a list, one below the other. A tablet that stands has room for two beside each other. */
export function Cards({ children, gap = 9 }: { readonly children: ReactNode; readonly gap?: number }) {
  const shape = useShape();
  const all = Children.toArray(children);
  if (shape !== "upright") return <Box gap={gap}>{all}</Box>;
  return (
    <Box gap={gap}>
      {all.map((one, i) =>
        i % 2 === 0 ? (
          <Box key={(one as { key?: string }).key ?? String(i)} row at="stretch" gap={gap}>
            <View style={{ flex: 1 }}>{one}</View>
            <View style={{ flex: 1 }}>{all[i + 1]}</View>
          </Box>
        ) : null,
      )}
    </Box>
  );
}

/** The left column: it moves by itself, and `foot` stays at its end. */
export function ListColumn({
  children,
  foot,
  gap = 9,
  head,
  scroll,
}: {
  readonly children: ReactNode;
  readonly scroll?: Ref<ScrollViewInstance>;
  readonly head?: ReactNode;
  readonly foot?: ReactNode;
  readonly gap?: number;
}) {
  const { c } = useLook();
  const room = useRoom();
  const shape = useShape();
  const isOnTop = shape === "wide";
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingLeft: room.left }}>
      <ScrollView
        {...(scroll ? { ref: scroll } : {})}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap,
          paddingTop: isOnTop ? room.top : 18,
          paddingHorizontal: isOnTop ? 20 : 28,
          paddingBottom: foot ? 12 : room.bottom + 12,
        }}
      >
        {head}
        {children}
      </ScrollView>
      {foot ? (
        <Box px={20} pt={8} pb={room.bottom + 6} gap={8}>
          {foot}
        </Box>
      ) : null}
    </View>
  );
}

/**
 * What a tab of a tablet shows: its first page, or what somebody has opened in it. `list`: then most of it stands beside this list, and
 * `first` is what stands there before anybody has chosen something.
 */
export function InTab({
  tab,
  list,
  first,
}: {
  readonly tab: TabInfo["name"];
  readonly list?: ReactNode;
  readonly first: ReactNode;
}) {
  const open = useOpenIn(tab);
  const top = open.at(-1);
  const found = top ? paneOf(top) : null;
  const isUpright = useShape() === "upright";
  const [all, setAll] = useState(false);
  const isWhole = isUpright && all;
  if (!found)
    return list ? (
      <SaysNoSignal>
        <Split list={list}>
          <Inside how="beside" leave={null} close={nothing}>
            {first}
          </Inside>
        </Split>
      </SaysNoSignal>
    ) : (
      <Inside how="full" leave={null} close={nothing}>
        {first}
      </Inside>
    );
  const { Of, params, place } = found;
  const close = () => closeThis(tab, top ?? "");
  if (place.how === "full" || !list)
    return (
      <Inside how="full" leave={() => closeLast(tab)} close={close} at={top}>
        <Of {...params} />
      </Inside>
    );
  return (
    <SaysNoSignal>
      <Split list={list} isWhole={isWhole}>
        <Inside
          how={isWhole ? "full" : "beside"}
          leave={isWhole || open.length > 1 ? () => closeLast(tab) : null}
          close={close}
          takeAll={setAll}
          at={top}
        >
          <Of {...params} />
        </Inside>
      </Split>
    </SaysNoSignal>
  );
}

/** The first page of a tab does not close. */
const nothing = () => undefined;

/** Whoever opens a page from here opens it on top of this one. When it stops, the list beside it goes on. */
function Inside({
  children,
  at = "",
  how,
  leave,
  close,
  takeAll,
}: Spot & {
  readonly children?: ReactNode;
  /** The address of the page. Another one begins anew. */
  readonly at?: string | undefined;
}) {
  const beside = useOpensBeside(true);
  return (
    <SpotIs value={{ how, leave, close, takeAll }}>
      <OpensItself value={beside}>
        <Broken key={at} alone={how === "full" && at !== ""}>
          {children}
        </Broken>
      </OpensItself>
    </SpotIs>
  );
}
