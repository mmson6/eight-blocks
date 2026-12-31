import type { RoastPlan } from "@eightblocks/contracts";
import { makeShared } from "@eightblocks/phone/api/shared";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { say } from "@eightblocks/phone/kit/say";
import { useHoldsStill } from "@eightblocks/phone/kit/still";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useStaysOn } from "../counter/stays-on";
import { Pane } from "../kit/pane";
import { Num, Swatch, Tick } from "../kit/parts";
import { PersonCard } from "../kit/person-card";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { tap } from "../taps/queue";
import { whyNot } from "../taps/use-tap";
import { useNowField } from "../today/big";
import { names } from "../today/matters";
import { useRoast } from "./day";
import { groupsOf, type OwnLine, ownOf, type PackCard, type PackGroup, restOf } from "./packing";
import { OldPaper, usePaper } from "./paper";
import { StaysHere } from "./stays-here";

/** Ticks of bags that are not from here. They live as long as the app runs. */
const own = makeShared<{ ticked: readonly string[] }>({ ticked: [] });

/** Bag by bag, in the order in which one grinds. Every device of the shop shows the same ticks (4.8). */
export function PackPage({ on = "next" }: { readonly on?: string }) {
  const { of, plan } = useRoast(on);
  if (!plan)
    return (
      <Pane title="Pack" home={paths.roast}>
        <Loaded of={of} needs="The list of bags">
          {() => null}
        </Loaded>
      </Pane>
    );
  return <Table plan={plan} />;
}

const BESIDE = 4;

function useTurn() {
  const { shop } = useShop();
  /** What the last tap on the name of a coffee has ticked, so that a second one takes back only that. */
  const [byName, setByName] = useState<Readonly<Record<string, readonly string[]>>>({});
  const turnSome = (cards: readonly PackCard[], packed: boolean) => {
    feel.tick();
    void tap(shop, { what: "pack", bags: cards.flatMap((x) => [...x.bags]), packed }).then((answer) => {
      if (answer.is === "no") say(whyNot(answer.code));
    });
  };
  return {
    turn: (card: PackCard, packed: boolean) => turnSome([card], packed),
    /** A tap on the name of a coffee: all its bags are packed (rule 24). */
    turnAll: (g: PackGroup) => {
      const cards = g.grinds.flatMap((x) => x.cards);
      const left = cards.filter((x) => !x.isPacked);
      const back = cards.filter((x) => byName[g.product]?.includes(x.key));
      if (left.length + back.length === 0) return;
      setByName({ ...byName, [g.product]: left.map((x) => x.key) });
      turnSome(left.length > 0 ? left : back, left.length > 0);
    },
  };
}

function Table({ plan }: { readonly plan: RoastPlan }) {
  const { work } = useShop();
  const shape = useShape();
  const scale = useScale();
  const { c, large } = useLook();
  const { turn, turnAll } = useTurn();
  const groups = useMemo(() => groupsOf(plan), [plan]);
  const mine = useMemo(() => ownOf(plan), [plan]);
  const isPhone = shape === "phone";
  // Four coffees stand beside each other. If there are more, one that is packed makes room for the next one (rule 77).
  const isPacked = (g: PackGroup) => g.done === g.of;
  const shown =
    isPhone || groups.length <= BESIDE
      ? groups
      : [...groups.filter((g) => !isPacked(g)), ...groups.filter(isPacked)];
  useHoldsStill(shown.map((g) => g.product).join());
  const [done, of] = [groups.reduce((n, g) => n + g.done, 0), groups.reduce((n, g) => n + g.of, 0)];
  const next = groups.flatMap((g) => g.grinds.flatMap((x) => x.cards)).find((x) => !x.isPacked);
  const isAll = of > 0 && done === of;
  const its = groups.find((g) => g.grinds.some((x) => x.cards.some((card) => card === next)));
  useStaysOn(
    next && its
      ? {
          color: its.color,
          name: w.shortCoffee(its.name),
          big: next.name,
          says: [
            { title: next.line, sub: its.grinds.find((x) => x.cards.includes(next))?.grind ?? "" },
            { title: `${done} of ${of}`, sub: of === 1 ? "bag is packed" : "bags are packed" },
          ],
        }
      : null,
  );
  const day = w.sentence(plan.on === work.today ? "today’s roast" : w.roastOf(plan.on, work.today));
  const stickers = `Print ${w.count(of, "sticker")}`;
  // A bag whose order is not complete stays here until then.
  const goes = plan.bagsToPack.filter((b) => b.waitsFor === null && !b.asked);
  const pickups = goes.some((b) => b.get === "pickup");
  const boxes = goes.some((b) => b.get === "shipping");
  const { print } = usePaper(plan, "pack");
  const head = (
    // In very large letters the buttons stand below the number.
    <Box row wrap={large && !isPhone} gap={isPhone ? 12 : 18} at="center">
      <Num size={isPhone ? 62 : 92 * scale}>{String(done)}</Num>
      <Box style={{ minWidth: 96 }}>
        <T
          k={isPhone ? "small" : "h1"}
          w={400}
          tone="soft"
          style={isPhone ? {} : { fontSize: 16, lineHeight: 21, letterSpacing: 0 }}
        >
          {isPhone ? day : `Pack ${w.goesOn(day)}`}
        </T>
        <T w={600} style={{ fontSize: 20, lineHeight: 26 }}>{`of ${w.count(of, "bag")}`}</T>
      </Box>
      {isPhone ? null : (
        <>
          <Bar done={done} of={of} />
          <Box row wrap gap={8} style={{ flexShrink: 1 }}>
            <Button kind="soft" icon="printer" small narrow to={paths.stickers({ on: plan.on })}>
              {shape === "wide" ? stickers : "Stickers"}
            </Button>
            <Button kind="soft" small narrow onPress={print}>
              Print the list
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
  const after = (
    <>
      {pickups ? (
        <Button large to={paths.shelfReady}>
          Put them on the shelf
        </Button>
      ) : null}
      {boxes ? (
        <Button large kind={pickups ? "soft" : "main"} to={paths.ship}>
          Print the labels for the boxes
        </Button>
      ) : null}
    </>
  );
  return (
    <Pane
      home={paths.roast}
      {...(isPhone ? { title: "Pack" } : {})}
      head={head}
      wide
      gap={isPhone ? 12 : 18}
      onRefresh={renewWork}
      right={
        isPhone ? (
          <Round icon="printer" label="Print the stickers" to={paths.stickers({ on: plan.on })} />
        ) : undefined
      }
      footer={
        isAll ? (
          after
        ) : isPhone && next ? (
          <Button large onPress={() => turn(next, true)}>
            {`${next.name} is packed`}
          </Button>
        ) : undefined
      }
    >
      {isPhone ? <Bar done={done} of={of} /> : null}
      {of === 0 && plan.stopped.length === 0 ? (
        <T tone="soft">No bag of this roast was ordered here.</T>
      ) : null}
      <StaysHere plan={plan} />
      <OldPaper plan={plan} what="pack" />
      {isAll ? (
        <Box row gap={12}>
          <Tick on size={34} />
          <Box flex gap={2}>
            <T k="h3">Everything is packed.</T>
            {plan.next && !boxes ? (
              <T k="small" tone="soft">{`The next roast is ${w.onWhen(plan.next, work.today)}.`}</T>
            ) : null}
          </Box>
        </Box>
      ) : null}
      {isPhone ? (
        <>
          {groups.map((g) => (
            <GroupOnPhone key={g.product} group={g} turn={turn} onName={() => turnAll(g)} />
          ))}
          {mine.length > 0 ? <OwnOnPhone lines={mine} /> : null}
          <Button kind="soft" onPress={print}>
            Print the list
          </Button>
        </>
      ) : (
        <Box row wrap at="start" gap={16}>
          {shown.map((g) => (
            <Column key={g.product} width={shape === "wide" ? 232 : 280}>
              <GroupHead group={g} onPress={() => turnAll(g)} />
              {g.grinds.map((x) => (
                <Box key={x.grind} gap={8}>
                  <T k="small" tone="soft" style={{ paddingLeft: 4, paddingTop: 4 }}>
                    {x.grind}
                  </T>
                  {x.cards.map((card) => (
                    <BagCard
                      key={card.key}
                      card={card}
                      color={g.color}
                      onPress={() => turn(card, !card.isPacked)}
                    />
                  ))}
                </Box>
              ))}
            </Column>
          ))}
          {mine.length > 0 ? (
            <Column width={shape === "wide" ? 232 : 280}>
              <OwnHead lines={mine} />
              <OwnLines lines={mine} />
            </Column>
          ) : null}
        </Box>
      )}
      {isPhone ? null : <View style={{ height: 1, backgroundColor: c.page }} />}
    </Pane>
  );
}

const Column = ({ children, width }: { readonly children: React.ReactNode; readonly width: number }) => (
  <View style={{ width, flexGrow: 1, maxWidth: width * 1.7, gap: 8 }}>{children}</View>
);

function Bar({ done, of }: { readonly done: number; readonly of: number }) {
  const { c } = useLook();
  const isPhone = useShape() === "phone";
  return (
    <View
      role="progressbar"
      aria-label={`${done} of ${w.count(of, "bag")} ${of === 1 ? "is" : "are"} packed`}
      aria-valuenow={done}
      aria-valuemin={0}
      aria-valuemax={Math.max(1, of)}
      style={{
        ...(isPhone ? {} : { flex: 1, minWidth: 60 }),
        height: 12,
        borderRadius: 6,
        backgroundColor: c.fill,
        overflow: "hidden",
      }}
    >
      <View style={{ height: 12, width: `${of === 0 ? 0 : (done / of) * 100}%`, backgroundColor: c.blue }} />
    </View>
  );
}

/** For whoever has the screen read aloud, because nobody sees there what a tap on the name does. */
const allOf = (g: PackGroup): string =>
  `${w.shortCoffee(g.name)}, ${g.of === 1 ? "the bag is" : `all ${g.of} bags are`} packed`;

function GroupHead({ group: g, onPress }: { readonly group: PackGroup; readonly onPress: () => void }) {
  // A column is as wide as the name of its coffee in very large letters, and the number stands below it.
  const { large } = useLook();
  const field = fieldOf(g.color);
  return (
    <On field={field}>
      <Press
        role="checkbox"
        on={g.done === g.of}
        label={allOf(g)}
        feel="card"
        round={byOs(22, 18)}
        onPress={onPress}
        style={{
          ...(large
            ? { paddingVertical: 8 }
            : { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }),
          minHeight: 54,
          paddingHorizontal: 18,
          backgroundColor: field.field,
        }}
      >
        <T w={600} flex={!large} style={{ fontSize: 19, lineHeight: 24 }}>
          {w.shortCoffee(g.name)}
        </T>
        {g.done === g.of ? (
          <Icon name="check" size={24} stroke={2.6} />
        ) : (
          <T w={500}>{`${g.done} of ${g.of}`}</T>
        )}
      </Press>
    </On>
  );
}

/** Not packed yet: large. Packed: small and gray, so that what is left can be seen from the grinder. */
function BagCard({
  card,
  color,
  onPress,
}: {
  readonly card: PackCard;
  readonly color: string;
  readonly onPress: () => void;
}) {
  const { c } = useLook();
  const { work } = useShop();
  if (!card.isPacked)
    return (
      <PersonCard
        name={card.name}
        size={22}
        lines={[card.line, restOf(card, work.today) ?? []].flat()}
        colors={[color]}
        badge={card.gift ? { says: "Gift", icon: "gift" } : card.get === "shipping" ? { says: "Box" } : null}
        ticked={false}
        onPress={onPress}
      />
    );
  return (
    <Press
      role="checkbox"
      on
      feel="card"
      round={16}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: 46,
        paddingHorizontal: 18,
        backgroundColor: c.fill,
      }}
    >
      <T w={500} tone="soft" flex>
        {card.name}
      </T>
      {card.gift || card.get === "shipping" ? (
        <Icon name={card.gift ? "gift" : "truck"} size={18} color={c.soft} stroke={2} />
      ) : null}
      <Icon name="check" size={21} color={c.blue} stroke={2.6} />
    </Press>
  );
}

function GroupOnPhone({
  group: g,
  turn,
  onName,
}: {
  readonly group: PackGroup;
  readonly turn: (card: PackCard, packed: boolean) => void;
  readonly onName: () => void;
}) {
  const { c } = useLook();
  const [open, setOpen] = useState<readonly string[]>([]);
  return (
    <Box gap={8}>
      <Press
        role="checkbox"
        on={g.done === g.of}
        label={allOf(g)}
        round={12}
        onPress={onName}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
      >
        <Swatch color={g.color} h={22} />
        <T k="h3" flex>
          {w.shortCoffee(g.name)}
        </T>
        <T tone="soft">{g.done === g.of ? "Done" : `${g.done} of ${g.of}`}</T>
      </Press>
      {g.grinds.map((x) => {
        const [packed, left] = [x.cards.filter((y) => y.isPacked), x.cards.filter((y) => !y.isPacked)];
        const isOpen = open.includes(x.grind);
        return (
          <Box key={x.grind} gap={8}>
            <T k="small" tone="soft" style={{ paddingLeft: 4 }}>
              {x.grind}
            </T>
            {packed.length > 0 ? (
              isOpen || packed.length === 1 ? (
                packed.map((card) => (
                  <BagCard key={card.key} card={card} color={g.color} onPress={() => turn(card, false)} />
                ))
              ) : (
                <Press
                  feel="card"
                  round={16}
                  onPress={() => setOpen([...open, x.grind])}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    minHeight: 50,
                    paddingHorizontal: 16,
                    backgroundColor: c.fill,
                  }}
                >
                  <T tone="soft" flex>
                    {names(packed)}
                  </T>
                  <Icon name="check" size={21} color={c.blue} stroke={2.6} />
                </Press>
              )
            ) : null}
            {left.map((card) => (
              <BagCard key={card.key} card={card} color={g.color} onPress={() => turn(card, true)} />
            ))}
          </Box>
        );
      })}
    </Box>
  );
}

function useOwn(lines: readonly OwnLine[]) {
  const { ticked } = own.useNow();
  return {
    ticked,
    done: lines.filter((l) => ticked.includes(l.key)).length,
    turn: (key: string) => {
      feel.tick();
      own.set(({ ticked: all }) => ({
        ticked: all.includes(key) ? all.filter((k) => k !== key) : [...all, key],
      }));
    },
  };
}
function OwnHead({ lines }: { readonly lines: readonly OwnLine[] }) {
  const now = useNowField();
  const { done } = useOwn(lines);
  return (
    <On field={now}>
      <Box row spread="between" gap={8} px={18} round={byOs(22, 18)} bg={now.field} style={{ minHeight: 54 }}>
        <T w={600} flex style={{ fontSize: 19, lineHeight: 24 }}>
          Your own
        </T>
        <T w={500}>{`${done} of ${lines.length}`}</T>
      </Box>
    </On>
  );
}
function OwnLines({ lines }: { readonly lines: readonly OwnLine[] }) {
  const { ticked, turn } = useOwn(lines);
  const places = [...new Set(lines.map((l) => l.where))];
  return places.map((where) => (
    <Box key={where} gap={8}>
      <T k="small" tone="soft" style={{ paddingLeft: 4, paddingTop: 4 }}>
        {where}
      </T>
      {lines
        .filter((l) => l.where === where)
        .map((l) => (
          <PersonCard
            key={l.key}
            name={l.name}
            size={18}
            lines={[l.line]}
            colors={[l.color]}
            ticked={ticked.includes(l.key)}
            quiet={ticked.includes(l.key)}
            onPress={() => turn(l.key)}
          />
        ))}
    </Box>
  ));
}
const OwnOnPhone = ({ lines }: { readonly lines: readonly OwnLine[] }) => (
  <Box gap={8}>
    <T k="h3" style={{ paddingTop: 6 }}>
      Your own
    </T>
    <OwnLines lines={lines} />
  </Box>
);
