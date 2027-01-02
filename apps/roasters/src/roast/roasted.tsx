import type { RoastPlan } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { ScrollView, View } from "react-native";
import { ClockLine } from "../kit/clock-line";
import { Pane } from "../kit/pane";
import { Num, Tile } from "../kit/parts";
import { useRoom, useScale, useShape } from "../kit/shape";
import { heads } from "../orders/people";
import { useLeftToUndo } from "../orders/theirs";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useTap } from "../taps/use-tap";
import { useNowField } from "../today/big";
import { personCount } from "../today/matters";
import { chooseDay, useRoast } from "./day";
import { batchCount } from "./plan";
import { StaysHere } from "./stays-here";
import { whoHears } from "./who-hears";

interface Step {
  readonly key: string;
  readonly icon: IconName;
  readonly n: number;
  /** "14 stickers to print", and as a line "Print 14 stickers". */
  readonly name: string;
  readonly line: string;
  readonly sub: string;
  readonly to: Href;
  readonly isDone?: boolean;
}
/** What comes after a roast, in the order in which it is done (4.7). */
function stepsOf(plan: RoastPlan, o: { readonly today: string; readonly zone: string }): readonly Step[] {
  const bags = plan.bagsToPack;
  const left = bags.filter((b) => !b.packed).length;
  const orders = new Set(bags.map((b) => b.number)).size;
  // An order with a bag from another roast is complete only then ("one trip", Web 2.8).
  const goes = bags.filter((b) => b.waitsFor === null && !b.asked);
  const pickups = new Set(goes.filter((b) => b.get === "pickup").map((b) => b.number)).size;
  const boxes = new Set(goes.filter((b) => b.get === "shipping").map((b) => b.number)).size;
  const stays = bags.filter((b) => b.waitsFor !== null);
  const days = [...new Set(stays.map((b) => b.waitsFor ?? ""))];
  const until = days.length === 1 && days[0] ? w.nearDay(days[0], o.today) : "another roast";
  const shelfBy = w.deadline(plan.pickupFrom, o.zone, o.today);
  return [
    ...(bags.length > 0
      ? [
          {
            key: "stickers",
            icon: "tag" as const,
            n: bags.length,
            name: bags.length === 1 ? "sticker to print" : "stickers to print",
            line: `Print ${w.count(bags.length, "sticker")}`,
            sub: "In the order in which you pack",
            to: paths.stickers({ on: plan.on }),
          },
          {
            key: "pack",
            icon: "box" as const,
            n: left,
            name: left === 1 ? "bag to pack" : "bags to pack",
            line: left === 0 ? "Everything is packed" : `Pack ${w.count(left, "bag")}`,
            sub: `For ${w.count(orders, "order")}`,
            to: paths.pack(plan.on),
            isDone: left === 0,
          },
        ]
      : []),
    ...(pickups > 0
      ? [
          {
            key: "shelf",
            icon: "orders" as const,
            n: pickups,
            name: pickups === 1 ? "pickup for the shelf" : "pickups for the shelf",
            line: `Bags for ${personCount(heads(goes.filter((b) => b.get === "pickup")))} on the shelf`,
            sub: `By ${shelfBy}`,
            to: paths.shelfReady,
          },
        ]
      : []),
    ...(boxes > 0
      ? [
          {
            key: "boxes",
            icon: "truck" as const,
            n: boxes,
            name: boxes === 1 ? "box to send" : "boxes to send",
            line: `Send ${w.count(boxes, "box", "boxes")}`,
            sub: "With your next mail",
            to: paths.ship,
          },
        ]
      : []),
    ...(stays.length > 0
      ? [
          {
            key: "stays",
            icon: "clock" as const,
            n: stays.length,
            name: `${stays.length === 1 ? "bag waits" : "bags wait"} for ${until}`,
            line: `Keep ${w.count(stays.length, "bag")} for ${until}`,
            sub: `Then the order of ${w.list([...new Set(stays.map((b) => b.name))])} is complete`,
            to: paths.pack(plan.on),
          },
        ]
      : []),
  ];
}
/** So many people wait for a bag of it, and when they hear that it is roasted. */
function useNews(plan: RoastPlan) {
  const { work } = useShop();
  const people = heads(
    whoHears(
      plan,
      plan.coffees.filter((c) => c.roasted),
    ),
  );
  const until = plan.undoUntil ? Date.parse(plan.undoUntil) : null;
  const left = useLeftToUndo(until);
  const { busy, wrong, run } = useTap();
  const undo = async () => {
    if (await run({ what: "undo_roasted", roast: plan.id }))
      say("It is not roasted yet. Nobody has heard of it.");
  };
  return {
    title:
      plan.state.is === "roasted" ? `Roasted at ${w.time(plan.state.at, work.timeZone)}.` : "It is roasted.",
    says:
      people === 0
        ? plan.bagsToPack.length > 0
          ? "Nobody hears of it before the rest of their order is roasted."
          : "Nobody waits for a bag of it."
        : left && until
          ? `${w.sentence(personCount(people))} ${people === 1 ? "hears" : "hear"} about it at ${w.time(new Date(until).toISOString(), work.timeZone)}.`
          : `${w.sentence(personCount(people))} ${people === 1 ? "knows" : "know"} it.`,
    after: people === 0 ? "You can take it back." : "After that it cannot be taken back.",
    left,
    busy,
    wrong,
    undo: () => void undo(),
  };
}

/** "Only the Rwanda", and it was the wrong one: that can be taken back, too, while the rest is still roasted. */
export function SomeIsRoasted({ plan }: { readonly plan: RoastPlan }) {
  const { c, large } = useLook();
  const news = useNews(plan);
  const names = plan.coffees.filter((x) => x.roasted).map((x) => w.shortCoffee(x.name));
  if (!news.left || names.length === 0) return null;
  return (
    <>
      <Box row={!large} gap={14} px={18} py={14} round={byOs(26, 20)} bg={c.card}>
        <Box flex={!large} gap={2}>
          <T k="h3">{`${w.list(names)} ${names.length === 1 ? "is" : "are"} roasted.`}</T>
          <T>{news.says}</T>
          <T k="small" tone="soft">{`You can take it back for ${news.left}`}</T>
        </Box>
        <Button kind="soft" small narrow busy={news.busy} onPress={news.undo}>
          Undo
        </Button>
      </Box>
      <Wrong>{news.wrong}</Wrong>
    </>
  );
}

/** On a phone it takes the place of the plan. */
export function RoastedOnPhone({ plan }: { readonly plan: RoastPlan }) {
  const { work } = useShop();
  const { large } = useLook();
  const now = useNowField();
  const news = useNews(plan);
  const steps = stepsOf(plan, { today: work.today, zone: work.timeZone });
  const { of } = batchCount(plan);
  const next = plan.days.find((d) => d.on > plan.on && d.state.is === "open");
  return (
    <>
      <On field={now}>
        <Box row={!large} gap={14} px={18} py={14} round={byOs(26, 20)} bg={now.field}>
          <Box flex={!large} gap={2}>
            <T w={600}>{news.says}</T>
            {news.left ? <T k="small" tone="soft">{`${news.after} ${news.left} left`}</T> : null}
          </Box>
          {news.left ? (
            <Button kind="pale" small narrow busy={news.busy} onPress={news.undo}>
              Undo
            </Button>
          ) : null}
        </Box>
      </On>
      <Wrong>{news.wrong}</Wrong>
      <StaysHere plan={plan} />
      <Rows title="Now" inset={62}>
        {steps.map((s) => (
          <Row
            key={s.key}
            strong
            title={s.line}
            sub={s.sub}
            picture={<Tile icon={s.isDone ? "check" : s.icon} shade={s.isDone ? "green" : "gray"} />}
            to={s.to}
          />
        ))}
        {steps.length === 0 ? (
          <Row
            title={plan.stopped.length > 0 ? "Nothing to pack" : "No bag of it was ordered here"}
            picture={<Tile icon="check" />}
          />
        ) : null}
      </Rows>
      <Rows title="Next" inset={62}>
        {next ? (
          <Row
            title={w.longDay(next.on)}
            sub={`${w.count(next.bags, "bag")} so far`}
            picture={<Tile icon="flame" />}
            to={paths.roastDay(next.on)}
          />
        ) : null}
        <Row
          title="Roast log"
          sub={
            of > 0
              ? `${w.sentence(w.count(of, "batch", "batches"))} of this roast`
              : "What went in, and what came out"
          }
          picture={<Tile icon="scale" />}
          to={paths.roastLog}
        />
      </Rows>
    </>
  );
}

/** On a tablet one half says it, and the other half what comes now. */
export function RoastedOnTablet({ plan }: { readonly plan: RoastPlan }) {
  const { work } = useShop();
  const { c, height } = useLook();
  const room = useRoom();
  const scale = useScale();
  const isWide = useShape() === "wide";
  const now = useNowField();
  const news = useNews(plan);
  const steps = stepsOf(plan, { today: work.today, zone: work.timeZone });
  const next = plan.days.find((d) => d.on > plan.on && d.state.is === "open");
  return (
    <View style={{ flex: 1, flexDirection: isWide ? "row" : "column", backgroundColor: c.page }}>
      <On field={now}>
        <View
          style={{
            backgroundColor: now.field,
            ...(isWide ? { width: "40%" } : { minHeight: height * 0.34 }),
            paddingTop: room.top + 24 * scale,
            paddingBottom: isWide ? room.bottom + 24 : 26,
            paddingLeft: room.left + 44 * scale,
            paddingRight: 36 * scale,
            gap: 14,
          }}
        >
          <T k="first" style={{ fontSize: 58 * scale, lineHeight: 62 * scale }}>
            {news.title}
          </T>
          <T k="h3" w={400} tone="soft">
            {`${news.says}${news.left ? ` ${news.after}` : ""}`}
          </T>
          <View style={{ flexGrow: 1 }} />
          <Wrong>{news.wrong}</Wrong>
          {news.left ? (
            <Button kind="pale" icon="undo" narrow large busy={news.busy} onPress={news.undo}>
              {`Undo, ${news.left} left`}
            </Button>
          ) : null}
          <ClockLine ground={now.field} />
        </View>
      </On>
      <ScrollView
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          gap: 16,
          paddingTop: isWide ? room.top + 14 : 24,
          paddingBottom: room.bottom + 14,
          paddingLeft: 30 + (isWide ? 0 : room.left),
          paddingRight: 34,
        }}
      >
        <Box row spread="between" gap={10}>
          <T k="h2">Now</T>
          <Box row gap={8}>
            {next ? (
              <Button kind="soft" icon="calendar" small narrow onPress={() => chooseDay(next.on)}>
                {w.day(next.on)}
              </Button>
            ) : null}
            <Button kind="soft" icon="scale" small narrow to={paths.roastLog}>
              Roast log
            </Button>
          </Box>
        </Box>
        <StaysHere plan={plan} />
        <Box row wrap at="stretch" gap={16} style={{ flexGrow: 1 }}>
          {steps.map((s) => (
            <Press
              key={s.key}
              feel="card"
              round={28}
              to={s.to}
              style={{
                backgroundColor: c.card,
                width: 230,
                flexGrow: 1,
                minHeight: 210 * scale,
                maxWidth: "49.4%",
                paddingHorizontal: 22,
                paddingVertical: 18,
              }}
            >
              <Box row spread="between">
                <Icon
                  name={s.isDone ? "check" : s.icon}
                  size={28}
                  color={s.isDone ? c.green : c.blue}
                  stroke={2}
                />
                <Icon name="next" size={20} color={c.faint} stroke={2.4} />
              </Box>
              <View style={{ flexGrow: 1, minHeight: 10 }} />
              <Num size={96 * scale}>{String(s.n)}</Num>
              <T w={600} style={{ fontSize: 20, lineHeight: 26 }}>
                {s.name}
              </T>
              <T tone="soft">{s.sub}</T>
            </Press>
          ))}
          {steps.length === 0 ? (
            <T tone="soft">
              {plan.stopped.length > 0 ? "Nothing to pack." : "No bag of it was ordered here."}
            </T>
          ) : null}
        </Box>
      </ScrollView>
    </View>
  );
}

/** The same by its address, from a notice: "/roasted/2027-04-20". */
export function RoastedPage({ on = "next" }: { readonly on?: string }) {
  const { of, plan } = useRoast(on);
  const isPhone = useShape() === "phone";
  if (plan && !isPhone) return <RoastedOnTablet plan={plan} />;
  return (
    <Pane title={plan?.state.is === "roasted" ? "Roasted" : "The roast"} home={paths.roast}>
      <Loaded of={of} needs="This roast">
        {() => (plan ? <RoastedOnPhone plan={plan} /> : null)}
      </Loaded>
    </Pane>
  );
}
