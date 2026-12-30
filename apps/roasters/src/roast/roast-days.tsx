import { getRoast, getRoastDays, type RoastRhythm } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Month } from "@eightblocks/phone/kit/month";
import { Press } from "@eightblocks/phone/kit/press";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { closeAll, useSpot } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Num, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { chooseDay } from "./day";

/** "Orders close at 6:00 pm the day before" */
export function closesSays(r: Pick<RoastRhythm, "closes">): string {
  const { daysBefore, at } = r.closes;
  const when =
    daysBefore === 0
      ? "on the same day"
      : daysBefore === 1
        ? "the day before"
        : `${w.numberWord(daysBefore)} days before`;
  return `Orders close at ${w.clock(at)} ${when}`;
}

/** All days with a roast, the month as a picture (4.12). */
export function RoastDaysPage() {
  const { shop, work, leads } = useShop();
  const { c, large } = useLook();
  const isPhone = useShape() === "phone";
  /** There is room for the bags below the number of a day. The list beside the month says them as well. */
  const says = !isPhone && !large;
  const spot = useSpot();
  const go = useGo();
  const plan = useAsk(getRoast, { params: { shop, on: "next" } }, { keep: true, fresh: 30 });
  const days = useAsk(getRoastDays, { params: { shop } }, { keep: true, fresh: 60, when: leads });
  const roasts = plan.data?.days.filter((d) => d.status !== "cancelled") ?? [];
  const bagsOn = new Map(roasts.map((d) => [d.on, d]));
  const off = (on: string) => days.data?.daysOff.some((o) => o.from <= on && on <= o.until) ?? false;
  const open = (on: string) => {
    chooseDay(on);
    if (spot) closeAll("roast");
    else go(paths.roastDay(on));
  };
  const calendar = (
    <Card>
      <Month
        today={work.today}
        least={0}
        most={2}
        day={(on) => {
          const roast = bagsOn.get(on);
          const isToday = on === work.today;
          const isOff = off(on);
          const ground = isToday ? c.ink : roast ? c.paleBlue : "transparent";
          const ink = isToday ? c.page : roast ? c.onPaleBlue : isOff ? c.soft : c.ink;
          const inside = (
            <>
              <T
                w={roast || isToday ? 700 : 400}
                color={ink}
                style={isOff ? { textDecorationLine: "line-through" } : {}}
              >
                {w.dayNumber(on)}
              </T>
              {roast && says ? (
                <T k="tiny" color={ink}>
                  {w.count(roast.bags, "bag")}
                </T>
              ) : null}
            </>
          );
          const look = {
            flex: 1,
            margin: 2,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: ground,
          } as const;
          return roast ? (
            <Press
              feel="card"
              round={12}
              onPress={() => open(on)}
              {...(says ? {} : { label: `${w.dayNumber(on)}, ${w.count(roast.bags, "bag")}` })}
              style={look}
            >
              {inside}
            </Press>
          ) : (
            <Box style={look}>{inside}</Box>
          );
        }}
      />
    </Card>
  );
  const soon = (
    <Rows inset={74}>
      {roasts.slice(0, 5).map((d) => (
        <Row
          key={d.on}
          strong
          title={w.weekdayLong(new Date(`${d.on}T12:00:00Z`).getUTCDay())}
          sub={
            d.status === "roasted"
              ? "Roasted"
              : `${d.bags === 0 ? "No order yet" : `${w.count(d.bags, "bag")} so far`}${d.status === "closed" ? ". Orders are closed" : ""}`
          }
          picture={
            <Box w={44} at="center">
              <Num size={30}>{w.dayNumber(d.on)}</Num>
            </Box>
          }
          onPress={() => open(d.on)}
        />
      ))}
      {roasts.length === 0 ? <Row title="No roast is planned" picture={<Tile icon="calendar" />} /> : null}
    </Rows>
  );
  const rhythm = days.data ? (
    <Rows inset={62}>
      {days.data.days.length > 0 ? (
        <Row
          title={`Every ${w.weekdays(days.data.days.map((d) => d.weekday))}`}
          sub={days.data.days[0] ? closesSays(days.data.days[0]) : undefined}
          picture={<Tile icon="repeat" />}
          to={paths.web("/days")}
        />
      ) : (
        <Row
          title="Roast on the same day each week"
          picture={<Tile icon="repeat" />}
          to={paths.web("/days")}
        />
      )}
      <Row
        title="One more roast"
        sub="On a day of its own"
        picture={<Tile icon="plus" />}
        to={paths.web("/days/extra")}
      />
      <Row
        title="Days off"
        sub={
          days.data.daysOff[0]
            ? w.daysInFull(days.data.daysOff[0].from, days.data.daysOff[0].until)
            : "Holidays, and a break"
        }
        picture={<Tile icon="sun" />}
        to={paths.shopAt("days-off")}
      />
    </Rows>
  ) : null;
  return (
    <Pane
      title="Roast days"
      home={paths.roast}
      wide
      long
      gap={16}
      aside={
        isPhone ? undefined : (
          <>
            {soon}
            {rhythm}
          </>
        )
      }
    >
      <Loaded of={plan} needs="The calendar" gone={<T tone="soft">No roast is planned.</T>}>
        {() => (
          <>
            {calendar}
            {isPhone ? soon : null}
            {isPhone ? rhythm : null}
          </>
        )}
      </Loaded>
    </Pane>
  );
}
