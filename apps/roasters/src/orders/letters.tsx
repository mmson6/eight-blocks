import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { type RefObject, useRef, useState } from "react";
import { type GestureResponderEvent, type ScrollViewInstance, View } from "react-native";
import { letterAt, lettersOf, MANY } from "./first-letters";
import { letterCards } from "./letter-cards";
import { useShelf } from "./lists";
import { byPerson } from "./people";
import { useShown } from "./shown";

/**
 * The letters of the shelf at its edge, from thirty people on (3.1). A tap or a finger that moves along them jumps to the first name with this
 * letter. A screen reader has the search, and hears nothing of them.
 */
export function Letters({
  scroll,
  top,
  bottom,
}: {
  readonly scroll: RefObject<ScrollViewInstance | null>;
  /** What lies over the beginning and the end of the list. */
  readonly top: number;
  readonly bottom: number;
}) {
  const shown = useShown();
  const { shelf } = useShelf();
  const people = byPerson(shelf);
  const [height, setHeight] = useState(0);
  const last = useRef<string | null>(null);
  if (shown !== "shelf" || people.length < MANY) return null;
  const all = lettersOf(people.map((p) => p.name));
  const jump = (e: GestureResponderEvent) => {
    const letter = letterAt(all, e.nativeEvent.locationY, height);
    const page = scroll.current?.getInnerViewRef();
    const card = letter ? letterCards.get(letter) : undefined;
    if (!letter || letter === last.current || !page || !card) return;
    last.current = letter;
    feel.tick();
    card.measureLayout(page, (_left, y) =>
      scroll.current?.scrollTo({ y: Math.max(0, y - top - 12), animated: false }),
    );
  };
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", right: 0, top, bottom, width: 26, justifyContent: "center" }}
    >
      <View
        testID="letters"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="box-only"
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={jump}
        onResponderMove={jump}
        onResponderRelease={() => {
          last.current = null;
        }}
        style={{ flexShrink: 1, alignItems: "center", justifyContent: "space-between" }}
      >
        {all.map((letter) => (
          <T
            key={letter}
            w={600}
            tone="link"
            maxFontSizeMultiplier={1}
            style={{ fontSize: 12, lineHeight: 20, flexShrink: 1, minHeight: 12 }}
          >
            {letter}
          </T>
        ))}
      </View>
    </View>
  );
}
