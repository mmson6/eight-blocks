import type { CoffeeAtWork, RoastPlan } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { openMenu } from "@eightblocks/phone/kit/menu";
import { Press } from "@eightblocks/phone/kit/press";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useRef } from "react";
import { type HostInstance, View } from "react-native";
import { Amount, Badge, Batches, Num } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useNowField } from "../today/big";
import { chooseDay, useSort, useUnit } from "./day";
import { batchCount, type CoffeeNow, coffeeNow, forAll, greenIn, inPounds, toWeigh } from "./plan";

const SHOWN = 4;
/** The next days with a roast, as tiles. */
export function Days({ plan, today }: { readonly plan: RoastPlan; readonly today: string }) {
  const { c } = useLook();
  const from = plan.on < today ? plan.on : today;
  const ahead = plan.days.filter((d) => d.on >= from && d.status !== "cancelled");
  const at = Math.max(0, ahead.findIndex((d) => d.on === plan.on) - (SHOWN - 1));
  return (
    <Box row gap={8} role="radiogroup" aria-label="Roast days">
      {ahead.slice(at, at + SHOWN).map((d) => {
        const on = d.on === plan.on;
        return (
          <Press
            key={d.on}
            role="radio"
            on={on}
            feel="card"
            round={byOs(20, 18)}
            onPress={() => chooseDay(d.on)}
            style={{
              flex: 1,
              minHeight: 58,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: on ? c.ink : c.card,
            }}
          >
            <T k="tiny" w={500} {...(on ? { color: c.page } : { tone: "soft" as const })}>
              {w.weekdayShort(new Date(`${d.on}T12:00:00Z`).getUTCDay())}
            </T>
            <T w={600} color={on ? c.page : c.ink} style={{ fontSize: 23, lineHeight: 27 }}>
              {w.dayNumber(d.on)}
            </T>
          </Press>
        );
      })}
    </Box>
  );
}

/** "32.2 lb green, 2 of 7 batches done" */
export function Total({ plan }: { readonly plan: RoastPlan }) {
  const now = useNowField();
  const unit = forAll(useUnit()[0]);
  const { done, of } = batchCount(plan);
  const isPhone = useShape() === "phone";
  return (
    <On field={now}>
      <Box
        row
        wrap
        spread="between"
        gap={10}
        px={18}
        py={10}
        round={byOs(24, 20)}
        bg={now.field}
        style={{ rowGap: 2 }}
      >
        <Amount
          n={toWeigh(greenIn(plan), unit)}
          unit={`${unit} green`}
          size={isPhone ? 46 : 42}
          unitSize={16}
        />
        {of > 0 ? (
          <View>
            <T w={600} right style={{ fontSize: 19, lineHeight: 24 }}>
              {`${done} of ${of}`}
            </T>
            <T k="tiny" tone="soft" right>
              batches done
            </T>
          </View>
        ) : null}
      </Box>
    </On>
  );
}

/** From nine on a number says it faster than so many rings (rule 23). */
const RINGS = 9;
export function Rings({ now, size = 26 }: { readonly now: CoffeeNow; readonly size?: number }) {
  if (now.of < RINGS) return <Batches all={now.states} size={size} />;
  const done = now.states.filter((s) => s === "done").length;
  return <T w={600}>{`${done} of ${now.of} batches done`}</T>;
}

const MENU_BELOW = 8;
/** A coffee in the list of the day: how many batches, and how far they are. */
export function PlanCard({
  plan,
  coffee: c,
  on,
}: {
  readonly plan: RoastPlan;
  readonly coffee: CoffeeAtWork;
  /** Its page stands beside the list. */
  readonly on: boolean;
}) {
  const { c: look, large } = useLook();
  const [unit] = useUnit();
  const isPhone = useShape() === "phone";
  const now = coffeeNow(c);
  const round = byOs(22, 18);
  const size = isPhone ? 27 : 22;
  return (
    <View
      style={{
        backgroundColor: look.card,
        borderRadius: round,
        overflow: "hidden",
        ...(on ? { boxShadow: `0px 0px 0px 2.5px ${look.ink}` } : {}),
      }}
    >
      <Press
        feel="card"
        round={round}
        to={paths.roastCoffee(plan.on, c.id)}
        on={on || undefined}
        style={{ paddingVertical: 12, paddingLeft: 26, paddingRight: 14, gap: 8, minHeight: 74 }}
      >
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 12,
            backgroundColor: fieldOf(c.look.color).field,
          }}
        />
        <Box row={!large} at="start" gap={large ? 2 : 10}>
          <Box flex={!large} gap={1}>
            <T w={600} style={{ fontSize: 18, lineHeight: 23 }}>
              {c.name}
            </T>
            {isPhone ? <T k="small" tone="soft">{`${inPounds(c.grams)} roasted`}</T> : null}
            {c.without ? <Badge shade="amber">Sold out for this roast</Badge> : null}
          </Box>
          <Box row={large} at={large ? "center" : "end"} gap={large ? 6 : 0} style={{ flexShrink: 0 }}>
            <Box row at="center" gap={5}>
              {now.of > 1 ? (
                <>
                  <Num size={size}>{String(now.of)}</Num>
                  <T tone="soft">×</T>
                </>
              ) : null}
              <Num size={size}>{toWeigh(now.each || c.greenGrams, unit)}</Num>
            </Box>
            {isPhone ? <T k="tiny" tone="soft">{`${unit} green`}</T> : null}
          </Box>
        </Box>
        <Box row style={{ minHeight: 28, paddingRight: 44 }}>
          <Rings now={now} size={isPhone ? 26 : 24} />
        </Box>
      </Press>
      {plan.coffees.length > 1 ? <Handle plan={plan} coffee={c} /> : null}
    </View>
  );
}

/** Two lines at the corner of a card. Not everybody can drag, so they open a menu (rule 74). */
function Handle({ plan, coffee }: { readonly plan: RoastPlan; readonly coffee: CoffeeAtWork }) {
  const { c } = useLook();
  const sort = useSort();
  const here = useRef<HostInstance>(null);
  const ids = plan.coffees.map((x) => x.id);
  const at = ids.indexOf(coffee.id);
  const move = (to: number) => () => {
    const rest = ids.filter((id) => id !== coffee.id);
    rest.splice(to, 0, coffee.id);
    sort(rest).catch(() => say("That did not work. Please try again."));
  };
  /** Before the first one that is not done yet. */
  const next = plan.coffees.findIndex((x) => !coffeeNow(x).isDone);
  const items = [
    ...(at > next && next >= 0 ? [{ name: "Roast it next", icon: "flame" as const, run: move(next) }] : []),
    ...(at > 0 ? [{ name: "One up", icon: "up" as const, run: move(at - 1) }] : []),
    ...(at < ids.length - 1 ? [{ name: "One down", icon: "down" as const, run: move(at + 1) }] : []),
  ];
  return (
    <View ref={here} collapsable={false} style={{ position: "absolute", right: 4, bottom: 4 }}>
      <Press
        label={`Move ${w.shortCoffee(coffee.name)}`}
        round={22}
        onPress={() =>
          here.current?.measureInWindow((x, y, _width, height) =>
            openMenu({ items, at: { x: x - 208, y: y + height + MENU_BELOW } }),
          )
        }
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name="grip" size={20} color={c.soft} stroke={2.2} />
      </Press>
    </View>
  );
}
