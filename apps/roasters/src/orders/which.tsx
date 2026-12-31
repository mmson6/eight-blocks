import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { useListWidth } from "../kit/in-tab";
import { Pane } from "../kit/pane";
import { PersonCard } from "../kit/person-card";
import { useRoom, useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { colorsIn } from "./cards";
import { Empty, useShelf } from "./lists";
import { byPerson, type Person } from "./people";

/** Where a tap on this person leads: they are found, so nobody asks for the name again. */
const theirs = (p: Person) =>
  p.lines.length > 1 ? paths.both(p.lines.map((l) => l.number)) : paths.orderFound(p.lines[0]?.number ?? "");

/** Two with the same first name: whoever stands there says the last one (3.6). */
export function WhichOnePage({ first = "" }: { readonly first?: string }) {
  const { work } = useShop();
  const { large } = useLook();
  const shape = useShape();
  const { all, here } = useShelf();
  const people = byPerson(all.filter((l) => w.firstName(l.called).toLowerCase() === first.toLowerCase()));
  // Two people may even have the same last name.
  const isSame = new Set(people.map((p) => p.called.toLowerCase())).size < people.length;
  const asks = isSame ? "Ask for the code." : "Ask for the last name.";
  /** "Here since 10:12", or when their bag came on the shelf. */
  const since = (p: Person) => {
    const [line] = p.lines;
    const isHere = here.find((h) => h.orders.some((o) => o.number === line?.number))?.since;
    const at = isHere ?? line?.readyAt;
    return at
      ? `${isHere ? "Here since" : "On the shelf since"} ${w.deadline(at, work.timeZone, work.today).replace(" today", "")}`
      : "Not on the shelf yet";
  };
  // Half the height of a tablet that stands is too low for this in very large letters. A list goes on below.
  const hasRoom = shape === "wide" || (shape === "upright" && !large);
  if (hasRoom && people.length === 2 && !isSame)
    return (
      <View style={{ flex: 1, flexDirection: "row" }}>
        {people.map((p, i) => (
          <Half
            key={p.key}
            person={p}
            since={since(p)}
            says={i === 0 ? `Which ${first}?` : asks}
            isFirst={i === 0}
          />
        ))}
      </View>
    );
  return (
    <Pane
      title={`Which ${first}?`}
      sub={`${w.sentence(w.numberWord(people.length))} people named ${first} have a bag here. ${isSame ? "Two of them have the same name, so ask for the code." : asks}`}
      home={paths.orders}
      {...(isSame
        ? {
            footer: (
              <Button icon="qr" large to={paths.code}>
                Type the four numbers
              </Button>
            ),
          }
        : {})}
    >
      <Box gap={12}>
        {people.map((p) => (
          <PersonCard
            key={p.key}
            name={p.called}
            size={32}
            lines={[w.bagsLine(p.lines.flatMap((l) => w.thatGo(l.items))), since(p)]}
            colors={colorsIn(p.lines)}
            to={theirs(p)}
          />
        ))}
        {people.length === 0 ? (
          <Empty title={`Nobody here is called ${first}.`}>
            Their bags are gone, or nobody has set them aside.
          </Empty>
        ) : null}
      </Box>
    </Pane>
  );
}

const LETTER = 0.58;
/** One of two, on the color of their coffee: it is the same color as on the sticker of the bag on the shelf. */
function Half({
  person: p,
  since,
  says,
  isFirst,
}: {
  readonly person: Person;
  readonly since: string;
  /** The question begins in the first half and ends in the second one. */
  readonly says: string;
  readonly isFirst: boolean;
}) {
  const { width, large } = useLook();
  const room = useRoom();
  const scale = useScale();
  const isUpright = useShape() === "upright";
  const list = useListWidth();
  const items = p.lines.flatMap((l) => w.thatGo(l.items));
  const look = items[0]?.look ?? { color: "straw" as const, bag: null };
  const field = fieldOf(look.color);
  const side = 28 * scale;
  // On Android the bar with the tabs lies over the left edge of a tablet that stands.
  const left = side + (isUpright && isFirst ? room.left : 0);
  const name = p.called.trim().replace(/\s+(\S+)$/, "\n$1");
  const longest = Math.max(...name.split("\n").map((x) => x.length));
  const wide = (isUpright ? width : width - list - room.left) / 2 - left - side;
  const size = Math.min(72 * scale, wide / (longest * LETTER));
  const [one] = items;
  const what =
    items.length === 1 && one?.quantity === 1
      ? `${w.shortCoffee(one.name)}\n${one.size}, ${w.grind(one.grind)}`
      : w.bagsLine(items);
  const high = (isUpright ? 230 : 290) * scale;
  return (
    <On field={field}>
      <View
        style={{
          flex: 1,
          backgroundColor: field.field,
          overflow: "hidden",
          paddingTop: room.top + 10,
          paddingBottom: isUpright ? 20 : room.bottom + 14,
          paddingLeft: left,
          paddingRight: side,
          // Both may have bought the same coffee.
          ...(isFirst ? {} : { borderLeftWidth: 1, borderLeftColor: "rgba(0,0,0,0.12)" }),
        }}
      >
        {/* Very large letters take the whole place, and nobody reads dark words on a bag. */}
        {large ? null : (
          <View
            aria-hidden
            pointerEvents="none"
            style={{ position: "absolute", right: -26 * scale, bottom: (isUpright ? 84 : 112) * scale }}
          >
            <BagPicture look={look} height={high} />
          </View>
        )}
        <T
          k="h2"
          {...(isFirst ? { accessibilityRole: "header" as const } : {})}
          maxFontSizeMultiplier={1.2}
          style={{ paddingBottom: (isUpright ? 14 : 30) * scale }}
        >
          {says}
        </T>
        <T
          k="hero"
          w={byOs(700, 600)}
          maxFontSizeMultiplier={1.1}
          style={{ fontSize: size, lineHeight: size * 1.02, letterSpacing: -size * 0.04 }}
        >
          {name}
        </T>
        <T k="h3" style={{ paddingTop: 14, maxWidth: isUpright ? "58%" : "100%" }}>
          {what}
        </T>
        <T tone="soft" style={{ paddingTop: 4, maxWidth: isUpright ? "58%" : "100%" }}>
          {since}
        </T>
        <View style={{ flexGrow: 1, minHeight: 12 }} />
        <Button kind="dark" large to={theirs(p)} label={`This one: ${p.called}`}>
          This one
        </Button>
      </View>
    </On>
  );
}
