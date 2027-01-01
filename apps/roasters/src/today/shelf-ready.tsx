import { firstNewsAt, isHeld, UNDO_READY_MINUTES } from "@eightblocks/core/live";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { View } from "react-native";
import { useStaysOn } from "../counter/stays-on";
import { closeAll, useSpot } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Tick } from "../kit/parts";
import { growthOf, PersonCard } from "../kit/person-card";
import { useShape } from "../kit/shape";
import { bagsSay, colorsIn } from "../orders/cards";
import { heads, inOrder } from "../orders/people";
import { paths } from "../paths";
import { serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { isHanded, type LineHere } from "../taps/after";
import { tap } from "../taps/queue";
import { useTap } from "../taps/use-tap";
import { useWork } from "./work";

/** Each bag to its letter, in the order of the shelf, one tap for each. The people hear it when all of them are told at once (4.10). */
export function ShelfReadyPage() {
  const { shop, work } = useShop();
  const shape = useShape();
  const spot = useSpot();
  const back = useBack(paths.today);
  const { day, toSetAside } = useWork();
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const { busy, wrong, run } = useTap();
  const zone = work.timeZone;
  const open = toSetAside.filter((l) => l.here?.what !== "ready" && !isHanded(l) && !isHeld(l.state));
  // What was promised for today comes first. With nothing of it left, the rest is there for whoever is early.
  const isDue = (l: LineHere) => l.pickupFrom === null || w.dayAt(l.pickupFrom, zone) <= work.today;
  const due = open.filter(isDue);
  const lines = [...(due.length > 0 ? due : open)].sort(inOrder);
  const chosen = lines.filter((l) => ticked.includes(l.number));
  const isAll = lines.length > 0 && chosen.length === lines.length;
  const by = lines
    .map((l) => l.pickupFrom)
    .filter((x) => x !== null)
    .sort()[0];
  const next = lines.find((l) => !ticked.includes(l.number));
  useStaysOn(
    next
      ? {
          color: next.items[0]?.look.color ?? null,
          name: next.items.map((i) => w.shortCoffee(i.name)).join(", "),
          big: next.name,
          says: [{ title: `${chosen.length} of ${lines.length}`, sub: "are on the shelf" }],
        }
      : null,
    lines.length > 0,
  );
  const morning = firstNewsAt(new Date(serverNow()), zone);
  const people = (n: number) => w.count(n, "person", "people");
  const turn = (number: string) => {
    feel.tick();
    setTicked(ticked.includes(number) ? ticked.filter((x) => x !== number) : [...ticked, number]);
  };
  const tell = async () => {
    const numbers = chosen.map((l) => l.number);
    const n = heads(chosen);
    if (!(await run({ what: "ready", numbers }))) return;
    setTicked([]);
    say({
      text: `${w.sentence(people(n))} ${n === 1 ? "hears" : "hear"} it ${morning ? `at ${w.time(morning, zone)}` : `in ${w.count(UNDO_READY_MINUTES, "minute")}`}.`,
      action: { name: "Undo", run: () => void tap(shop, { what: "undo_ready", numbers }) },
    });
    if (numbers.length === lines.length) spot ? closeAll("index") : back();
  };
  const how = `Put them in this order, by first name, and tap each one.${by ? ` They were promised for ${w.deadline(by, zone, work.today).replace(" today", "")}.` : ""}`;
  return (
    <Pane
      title={
        lines.length === 0
          ? "Everything is on the shelf."
          : shape === "phone"
            ? "Put on the shelf"
            : `Put the bags for ${people(heads(lines))} on the shelf.`
      }
      sub={
        lines.length === 0
          ? "Nothing waits to be set aside."
          : shape === "phone"
            ? `The bags for ${people(heads(lines))}. ${how}`
            : how
      }
      home={paths.today}
      wide
      gap={shape === "phone" ? 9 : 18}
      right={
        lines.length > 0 ? (
          <Button
            kind="soft"
            small
            narrow
            onPress={() => setTicked(isAll ? [] : lines.map((l) => l.number))}
            label={isAll ? "None of them" : "All of them are here"}
          >
            {shape === "phone" ? (isAll ? "None" : "All") : isAll ? "None of them" : "All of them are here"}
          </Button>
        ) : undefined
      }
      footer={
        lines.length > 0 ? (
          <Button large busy={busy} off={chosen.length === 0} onPress={() => void tell()}>
            {chosen.length === 0 ? "Tell them that it is ready" : `Tell ${people(heads(chosen))} it is ready`}
          </Button>
        ) : undefined
      }
      under={
        lines.length > 0 ? (
          <T k="small" tone="soft" center={shape === "phone"}>
            {morning
              ? `It is early. They hear about it at ${w.time(morning, zone)}. Until then you can take one back.`
              : `They hear about it ${w.count(UNDO_READY_MINUTES, "minute")} after your tap. Until then you can take one back.`}
          </T>
        ) : undefined
      }
    >
      <Wrong>{wrong}</Wrong>
      <Loaded of={day} needs="The shelf">
        {() =>
          shape === "phone" ? (
            <Box gap={8}>
              {lines.map((l) => (
                <PersonCard
                  key={l.number}
                  name={l.name}
                  size={22}
                  lines={bagsSay(l)}
                  colors={colorsIn([l])}
                  badge={l.wasBoxed ? { says: "In a box. Take it out", shade: "amber" } : null}
                  ticked={ticked.includes(l.number)}
                  onPress={() => turn(l.number)}
                />
              ))}
            </Box>
          ) : (
            <Box row wrap at="start" style={{ rowGap: 24 }}>
              {lines.map((l) => (
                <Standing
                  key={l.number}
                  line={l}
                  on={ticked.includes(l.number)}
                  onPress={() => turn(l.number)}
                />
              ))}
            </Box>
          )
        }
      </Loaded>
    </Pane>
  );
}

/** One bag as it stands on the shelf, with its name under it. */
function Standing({
  line: l,
  on,
  onPress,
}: {
  readonly line: LineHere;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  const { c, dark, text } = useLook();
  const grows = Math.min(text, 1.5);
  const looks = w
    .thatGo(l.items)
    .slice(0, 3)
    .map((i) => i.look);
  const says = bagsSay(l).join(". ");
  const height = looks.length > 1 ? 100 : 114;
  return (
    <Press
      onPress={onPress}
      on={on || undefined}
      label={`${l.name}, ${says}. ${on ? "On the shelf" : "Not on the shelf yet"}`}
      style={{
        width: "20%",
        minWidth: 168 * grows,
        maxWidth: 230 * grows,
        flexGrow: 1,
        alignItems: "center",
      }}
    >
      <Box row at="end" spread="center" h={122} style={{ alignSelf: "stretch" }}>
        {looks.map((look, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: bags that never move
          <View key={i} style={i > 0 ? { marginLeft: -26 } : {}}>
            <BagPicture look={look} height={height} />
          </View>
        ))}
      </Box>
      <View style={{ alignSelf: "stretch", height: 12, backgroundColor: dark ? "#4A3A2E" : "#C9B49B" }} />
      <View
        style={{
          alignSelf: "stretch",
          marginHorizontal: 6,
          backgroundColor: c.card,
          borderBottomLeftRadius: 20,
          borderBottomRightRadius: 20,
          overflow: "hidden",
          alignItems: "center",
          paddingHorizontal: 8,
          paddingBottom: 12,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            height: 7,
            alignSelf: "stretch",
            marginHorizontal: -8,
            marginBottom: 8,
          }}
        >
          {colorsIn([l]).map((color) => (
            <View key={color} style={{ flex: 1, backgroundColor: fieldOf(color).field }} />
          ))}
        </View>
        <T w={700} center maxFontSizeMultiplier={growthOf(l.name)} style={{ fontSize: 21, lineHeight: 26 }}>
          {l.name}
        </T>
        <T k="note" tone="soft" center>
          {says}
        </T>
        {l.wasBoxed ? (
          <T k="note" center>
            In a box. Take it out
          </T>
        ) : null}
      </View>
      <View style={{ position: "absolute", top: 0, right: 14 }}>
        <Tick on={on} size={38} />
      </View>
    </Press>
  );
}
