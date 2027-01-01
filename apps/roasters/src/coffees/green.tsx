import { type AnswerOf, getGreen } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { Pane } from "../kit/pane";
import { Amount, Hint, Swatch, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useCoffees } from "./coffees";
import { lb } from "./tab";

type Green = AnswerOf<typeof getGreen>;
type Lot = Green["lots"][number];

/** How long each green coffee lasts, and what to order next (5.10). */
export function GreenPage() {
  const { shop, can } = useShop();
  const isPhone = useShape() === "phone";
  const of = useAsk(getGreen, { params: { shop } }, { keep: true, fresh: 60 });
  return (
    <Pane
      title="Green coffee"
      home={paths.coffees}
      gap={12}
      wide
      onRefresh={() => of.refetch()}
      right={
        can.manager ? (
          isPhone ? (
            <Round icon="plus" label="Green arrived" to={paths.arrived} />
          ) : (
            <>
              <Button kind="soft" small narrow icon="plus" to={paths.arrived}>
                Green arrived
              </Button>
              <Button kind="soft" small narrow icon="scale" to={paths.count}>
                Count the shelf
              </Button>
            </>
          )
        ) : undefined
      }
      footer={
        isPhone && can.manager ? (
          <Button kind="soft" large icon="scale" to={paths.count}>
            Count the shelf
          </Button>
        ) : undefined
      }
    >
      <Loaded of={of} needs="Your green coffee">
        {(green) => (green.hasLots ? <Shelf green={green} /> : <NoGreen />)}
      </Loaded>
    </Pane>
  );
}

function NoGreen() {
  const { can } = useShop();
  return (
    <Card gap={14}>
      <Box gap={4}>
        <T k="card">When does it run out?</T>
        <T tone="soft">
          Say what stands on your shelf once. From then on this page counts with each roast, and says when to
          order.
        </T>
      </Box>
      {can.manager ? <Button to={paths.arrived}>Write down the first bag</Button> : null}
    </Card>
  );
}

function Shelf({ green }: { readonly green: Green }) {
  const { work, can } = useShop();
  const isPhone = useShape() === "phone";
  const lots = green.lots.filter((l) => l.onHandLb > 0 || l.aWeekLb > 0);
  const [order] = green.orders;
  const first = order ? green.lots.find((l) => l.id === order.lines[0]?.lotId) : undefined;
  return (
    <>
      {order && first ? (
        <Hint
          icon="clock"
          shade="amber"
          end={
            can.manager ? (
              <Button kind="white" small narrow to={paths.web("/ahead/green/order")}>
                Order it
              </Button>
            ) : null
          }
        >
          {`Order ${w.list(order.lines.map((l) => w.shortCoffee(l.word)))} by ${w.longDay(order.by).replace(/, \d{4}$/, "")}. ${
            first.runsOutOn ? `It runs out on ${w.dateName(first.runsOutOn)}.` : ""
          }`.trim()}
        </Hint>
      ) : null}
      {green.withoutPrice.length > 0 && can.manager ? (
        <Rows inset={62}>
          {green.withoutPrice.map((x) => (
            <Row
              key={x.id}
              title={`${lb(x.pounds)} of ${w.shortCoffee(x.word)} came in`}
              sub={`${x.by ? `${w.sentence(w.byWhom(x.by))}. ` : ""}What did it cost?`}
              picture={<Tile icon="dollar" shade="amber" />}
              to={paths.arrivedLot(x.lotId)}
            />
          ))}
        </Rows>
      ) : null}
      {green.waiting.length > 0 ? (
        <Rows inset={62}>
          {green.waiting.map((x) => (
            <Row
              key={x.id}
              title={`${lb(x.pounds)} of ${w.shortCoffee(x.word)} on the way`}
              sub={
                x.expectedOn
                  ? `${x.late ? "It should have been here" : "Expected"} ${w.onDay(x.expectedOn, work.today)}. Is it here?`
                  : "Is it here?"
              }
              picture={<Tile icon="truck" {...(x.late ? { shade: "amber" as const } : {})} />}
              {...(can.manager ? { to: paths.arrivedLot(x.lotId) } : {})}
            />
          ))}
        </Rows>
      ) : null}
      {isPhone ? (
        <Card gap={18}>
          {lots.map((l) => (
            <LotBar key={l.id} lot={l} />
          ))}
        </Card>
      ) : (
        <Box row wrap gap={12} at="stretch">
          {lots.map((l) => (
            <View key={l.id} style={{ width: "48%", flexGrow: 1 }}>
              <Card>
                <LotBar lot={l} />
              </Card>
            </View>
          ))}
        </Box>
      )}
      {green.ending.map((x) => (
        <Hint key={x.lotId} icon="leaf">
          {`${w.shortCoffee(x.word)} is the last of its kind and ends on ${w.dateName(x.endsOn)}.${
            x.coffees.length > 0
              ? ` ${w.list(x.coffees.map((c) => w.shortCoffee(c.name)))} ${x.coffees.length === 1 ? "is" : "are"} made of it.`
              : ""
          }`}
        </Hint>
      ))}
      <T k="note" tone="soft">
        {`${lb(green.pounds)} in the shop.${
          green.safetyDays > 0
            ? ` We count ${w.count(green.safetyDays, "spare day")} into every date, so one late truck does not empty your shelf.`
            : ""
        }`}
      </T>
    </>
  );
}

/** So many days are the whole bar. */
const WHOLE = 120;
/** How much of it is there, and how long that lasts. A bar that is nearly empty is amber. */
function LotBar({ lot: l }: { readonly lot: Lot }) {
  const { c } = useLook();
  const { data } = useCoffees();
  const { work } = useShop();
  const coffee = data?.coffees.find((x) => x.name === l.name);
  const isLow = l.state !== "fine";
  return (
    <Box gap={10}>
      <Box row gap={12}>
        <Swatch color={coffee?.look.color ?? "straw"} h={34} />
        <Box flex gap={1}>
          <T k="row" w={600}>
            {w.shortCoffee(l.word)}
          </T>
          <T k="rowSub" tone="soft">
            {l.runsOutOn ? `until ${w.day(l.runsOutOn, work.today)}` : "Nothing is made of it now"}
          </T>
        </Box>
        <Amount n={Math.round(l.onHandLb).toLocaleString("en-US")} unit="lb" size={34} unitSize={16} />
      </Box>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.fill, overflow: "hidden" }} aria-hidden>
        <View
          style={{
            height: 8,
            borderRadius: 4,
            width: `${Math.max(2, Math.min(100, (l.days / WHOLE) * 100))}%`,
            backgroundColor: isLow ? "#C77D14" : c.blue,
          }}
        />
      </View>
    </Box>
  );
}
