import { type RoastPlan, roastEarly } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { askUser } from "@eightblocks/phone/platform/dialog";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { Pane } from "../kit/pane";
import { Num, PartsBar, Swatch, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { inPounds, toWeigh } from "./plan";

const sum = (all: readonly { readonly bags: number }[]) => all.reduce((n, x) => n + x.bags, 0);
/** What still comes before orders close: some of it is certain, and the rest is a guess from the roasts before. */
function stillComes(plan: RoastPlan): string {
  const [regular, gifts, more] = [sum(plan.regular), sum(plan.gifts), plan.usualMore ?? 0];
  return [
    regular > 0
      ? `${w.sentence(w.numberWord(regular))} more ${regular === 1 ? "is" : "are"} certain: regular orders.`
      : "",
    more > 0
      ? `${regular > 0 ? "And about" : "About"} ${w.numberWord(more)} more usually ${more === 1 ? "comes" : "come"} until then.`
      : "",
    gifts > 0
      ? `${w.sentence(w.count(gifts, "gift"))} ${gifts === 1 ? "waits" : "wait"} for an address.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
/** "4 bags, and 1.5 lb for the shelf" */
export function whatFor(c: RoastPlan["coffees"][number]): string {
  const { website, wholesale, shelf } = c.extra;
  const own = [
    c.businessGrams > 0 ? `${inPounds(c.businessGrams)} for cafés` : "",
    website > 0 ? `${inPounds(website)} for your website` : "",
    wholesale > 0 ? `${inPounds(wholesale)} for other cafés` : "",
    shelf > 0 ? `${inPounds(shelf)} for the shelf` : "",
  ].filter(Boolean);
  if (c.bags === 0) return own.length > 0 ? w.sentence(w.list(own)) : "Nothing yet";
  return own.length > 0 ? `${w.count(c.bags, "bag")}, and ${w.list(own)}` : w.count(c.bags, "bag");
}

const PER_BAR = 1.25;
function SoFar({ plan }: { readonly plan: RoastPlan }) {
  const { c } = useLook();
  const [regular, more] = [sum(plan.regular), plan.usualMore ?? 0];
  const all = plan.bags + regular + more;
  return (
    <PartsBar
      h={16}
      parts={[
        { key: "now", part: plan.bags, color: c.blue },
        { key: "regular", part: regular, color: c.tab },
        { key: "more", part: more, color: c.paleBlue },
        { key: "rest", part: Math.max(1, all * (PER_BAR - 1)), color: c.fill },
      ]}
    />
  );
}

/** "Orders close today at 6:00 pm. 6 bags so far." (4.11) */
export function AheadCard({ plan }: { readonly plan: RoastPlan }) {
  const { work } = useShop();
  const comes = stillComes(plan);
  return (
    <Card gap={8}>
      <T k="small" tone="soft">
        {`Orders close ${w.deadline(plan.orderBy, work.timeZone, work.today)}`}
      </T>
      <Box row at="end" gap={8}>
        <Num size={64}>{String(plan.bags)}</Num>
        <T w={600} style={{ fontSize: 20, lineHeight: 26, paddingBottom: 7 }}>
          {plan.bags === 1 ? "bag so far" : "bags so far"}
        </T>
      </Box>
      <SoFar plan={plan} />
      {comes ? (
        <T k="small" tone="soft">
          {comes}
        </T>
      ) : null}
    </Card>
  );
}

/** The same as the larger part of a tablet. */
export function AheadPane({ plan }: { readonly plan: RoastPlan }) {
  const { work } = useShop();
  const { c } = useLook();
  const scale = useScale();
  const isWide = useShape() === "wide";
  const comes = stillComes(plan);
  const size = (isWide ? 230 : 170) * scale;
  return (
    <Pane gap={18} wide>
      <T k="h1" w={400} tone="soft" style={{ fontSize: 21, lineHeight: 28, letterSpacing: 0 }}>
        {`${w.longDay(plan.on)}. Orders close ${w.deadline(plan.orderBy, work.timeZone, work.today)}`}
      </T>
      <Box row at="end" gap={12}>
        <Num size={size}>{String(plan.bags)}</Num>
        <T w={600} style={{ fontSize: 34 * scale, lineHeight: 42 * scale, paddingBottom: size * 0.1 }}>
          {plan.bags === 1 ? "bag so far" : "bags so far"}
        </T>
      </Box>
      <Card gap={14}>
        <SoFar plan={plan} />
        {comes ? (
          <T k="body" tone="soft">
            {comes}
          </T>
        ) : null}
      </Card>
      <Box row wrap at="stretch" gap={14}>
        {plan.coffees.map((x) => (
          <Box
            key={x.id}
            gap={6}
            px={20}
            py={18}
            round={26}
            bg={c.card}
            style={{ width: 230, flexGrow: 1, maxWidth: plan.coffees.length > 2 ? "49%" : "100%" }}
          >
            <Box row gap={12}>
              <Swatch color={x.look.color} />
              <T w={600} flex style={{ fontSize: 20, lineHeight: 26 }}>
                {x.name}
              </T>
            </Box>
            <T tone="soft">{whatFor(x)}</T>
            <View style={{ flexGrow: 1 }} />
            <Box row at="end" gap={8}>
              <Num size={48}>{toWeigh(x.greenGrams, "lb")}</Num>
              <T w={500} style={{ paddingBottom: 7 }}>
                lb green
              </T>
            </Box>
          </Box>
        ))}
      </Box>
    </Pane>
  );
}

/** What can be done with a roast that is still ahead, and the way to all the others. */
export function AheadRows({ plan }: { readonly plan: RoastPlan }) {
  const { shop, can, work } = useShop();
  const { busy, wrong, run } = usePersonPress();
  const isToday = plan.state.is === "open" && plan.state.isToday;
  const early = () =>
    run(
      async () => {
        await ask(roastEarly, { params: { shop, id: plan.id } });
        await renewWork();
        say("Orders for it are closed. You can roast it now.");
      },
      (error) => (error.code === "too_late" ? "That roast is closed already." : null),
    );
  return (
    <>
      <Wrong>{wrong}</Wrong>
      <Rows inset={62}>
        <Row
          title={isToday ? "Roast it now" : "Roast it today"}
          sub="Orders close now. Regular orders come along"
          picture={<Tile icon="flame" />}
          busy={busy}
          onPress={() =>
            askUser({
              title: isToday
                ? "Close orders and roast now?"
                : `Roast the coffee of ${w.longDay(plan.on)} today?`,
              text: `Nobody can order for ${isToday ? "today" : w.longDay(plan.on)} anymore. People still pick up on the day that we told them, and you can put the bags on the shelf earlier.`,
              buttons: [
                { name: "Not now", kind: "cancel" },
                { name: "Close orders and roast", run: () => void early() },
              ],
            })
          }
        />
        {can.manager ? (
          <Row title="Move it, or call it off" picture={<Tile icon="undo" />} to={paths.moveRoast(plan.on)} />
        ) : null}
        <Row title="All roast days" picture={<Tile icon="calendar" />} to={paths.roastDays} />
        <Row title="Roast log" picture={<Tile icon="scale" />} to={paths.roastLog} />
      </Rows>
    </>
  );
}
