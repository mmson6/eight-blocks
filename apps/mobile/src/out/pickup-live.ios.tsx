import type { LiveCard } from "@eightblocks/contracts";
import { Button, Capsule, HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  activityBackgroundTint,
  background,
  bold,
  buttonStyle,
  clipShape,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  minimumScaleFactor,
  padding,
} from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";

// The order on the lock screen of an iPhone, and around its camera (App C.1). A part of the phone draws it that knows nothing of our app: this
// function goes there as a text. So everything that it needs stands inside of it, also the colors of the coffees (look/colors.ts).

const layout = (card: LiveCard, at: LiveActivityEnvironment) => {
  "widget";
  // A press on a card without a signal: from the moment `turns` on, the phone itself says that this one is old.
  const face = (at.isStale && card.next) || card.now;
  const DARK = "#FFFFFF";
  const FIELDS: Record<string, [ground: string, ink: string]> = {
    raspberry: ["#B9405C", DARK],
    currant: ["#8E2A40", DARK],
    plum: ["#5B3A5E", DARK],
    rust: ["#B04A2F", DARK],
    peach: ["#F2C6AE", "#2A1710"],
    blossom: ["#EBCBD3", "#2E161D"],
    mango: ["#F0A85A", "#2C1904"],
    honey: ["#EDB64B", "#2C1E02"],
    straw: ["#E2C272", "#2A2008"],
    lemon: ["#EFD36B", "#2A2204"],
    lime: ["#C3CC7A", "#1F230A"],
    sage: ["#A9BDA3", "#142016"],
    caramel: ["#E09A5C", "#2A1606"],
    hazelnut: ["#D9B68E", "#2A1C0E"],
    cinnamon: ["#9C5834", DARK],
    cocoa: ["#54402F", DARK],
    chocolate: ["#2A201C", DARK],
    smoke: ["#3A3A3C", DARK],
  };
  const [field, onField] = FIELDS[card.color] ?? FIELDS.straw ?? ["#E2C272", "#2A2008"];
  const isClosed = face.tone === "closed";
  // On a dark screen that saves its battery, a bright field would be a lamp.
  const ground = at.isLuminanceReduced ? "#000000" : isClosed ? "#E9E6E0" : field;
  const ink = at.isLuminanceReduced ? "#FFFFFF" : isClosed ? "#15171A" : onField;
  const paper = ink === "#FFFFFF" ? "#FFFFFF2E" : "#FFFFFF73";
  const clock = face.time ? `${face.time.hour} ${face.time.half}` : null;

  const words = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size: 20, weight: "bold" }), foregroundStyle(ink), lineLimit(2)]}>
        {face.title}
      </Text>
      {face.line ? (
        <Text modifiers={[font({ size: 15 }), foregroundStyle(ink), lineLimit(2)]}>{face.line}</Text>
      ) : null}
    </VStack>
  );
  const hour = face.time ? (
    <VStack alignment="trailing" spacing={0}>
      <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(ink)]}>
        {face.time.label}
      </Text>
      <HStack alignment="lastTextBaseline" spacing={4}>
        <Text modifiers={[font({ size: 38 }), kerning(-2), foregroundStyle(ink)]}>{face.time.hour}</Text>
        <Text modifiers={[font({ size: 16, weight: "semibold" }), foregroundStyle(ink)]}>
          {face.time.half}
        </Text>
      </HStack>
    </VStack>
  ) : null;
  /** What the counter has to read. */
  const name = face.name ? (
    <Text
      modifiers={[
        font({ size: 40, weight: "bold" }),
        kerning(-1.5),
        foregroundStyle(ink),
        lineLimit(1),
        minimumScaleFactor(0.5),
      ]}
    >
      {face.name}
    </Text>
  ) : null;
  const button = (says: string, target: string, isMain: boolean) => (
    <Button
      target={target}
      modifiers={[buttonStyle("plain"), frame({ maxWidth: 10_000 }), frame({ height: 46 })]}
    >
      <Text
        modifiers={[
          font({ size: 16, weight: "semibold" }),
          foregroundStyle(isMain ? (ink === "#FFFFFF" ? "#15171A" : "#FFFFFF") : ink),
          frame({ maxWidth: 10_000 }),
          frame({ height: 46 }),
          background(isMain ? ink : paper),
          clipShape("capsule"),
        ]}
      >
        {says}
      </Text>
    </Button>
  );
  const buttons =
    face.here || face.no ? (
      <HStack spacing={8}>
        {face.here ? button(face.here, `here:${card.key}`, true) : null}
        {face.no ? button(face.no, `not_today:${card.key}`, false) : null}
      </HStack>
    ) : null;
  const small = clock ?? (face.name ? "Say it" : "");
  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={12}
        modifiers={[padding({ horizontal: 18, vertical: 16 }), activityBackgroundTint(ground)]}
      >
        <HStack alignment="top">
          {words}
          <Spacer />
          {hour}
        </HStack>
        {name}
        {buttons}
      </VStack>
    ),
    // Beside the camera there is room for one word.
    compactLeading: <Image systemName="cup.and.saucer.fill" color={field} />,
    compactTrailing: (
      <Text modifiers={[font({ size: 14, weight: "semibold" }), foregroundStyle("#FFFFFF")]}>{small}</Text>
    ),
    minimal: <Image systemName="cup.and.saucer.fill" color={field} />,
    expandedLeading: (
      <Text
        modifiers={[
          font({ size: 17 }),
          bold(),
          foregroundStyle("#FFFFFF"),
          lineLimit(2),
          padding({ leading: 6 }),
        ]}
      >
        {face.title}
      </Text>
    ),
    expandedTrailing: (
      <Text
        modifiers={[
          font({ size: 17, weight: "semibold" }),
          foregroundStyle("#FFFFFF"),
          padding({ trailing: 6 }),
        ]}
      >
        {clock ?? ""}
      </Text>
    ),
    expandedBottom: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ horizontal: 6, top: 2 })]}>
        {face.name ? (
          <Text
            modifiers={[
              font({ size: 34, weight: "bold" }),
              foregroundStyle("#FFFFFF"),
              lineLimit(1),
              minimumScaleFactor(0.5),
            ]}
          >
            {face.name}
          </Text>
        ) : face.line ? (
          <Text modifiers={[font({ size: 15 }), foregroundStyle("#FFFFFFB8")]}>{face.line}</Text>
        ) : null}
        {face.here ? (
          <Button
            target={`here:${card.key}`}
            modifiers={[buttonStyle("plain"), frame({ maxWidth: 10_000 }), frame({ height: 40 })]}
          >
            <HStack
              modifiers={[
                frame({ maxWidth: 10_000 }),
                frame({ height: 40 }),
                background(field),
                clipShape("capsule"),
              ]}
            >
              <Text modifiers={[font({ size: 16, weight: "semibold" }), foregroundStyle(onField)]}>
                {face.here}
              </Text>
            </HStack>
          </Button>
        ) : (
          <Capsule modifiers={[foregroundStyle(field), frame({ maxWidth: 10_000 }), frame({ height: 5 })]} />
        )}
      </VStack>
    ),
  };
};

/** The phone keeps how it is drawn. The app only has to say it once, each time it starts. */
createLiveActivity<LiveCard>("PickupLive", layout);
