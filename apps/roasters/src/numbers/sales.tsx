import { type AnswerOf, getSales } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { useCoffees } from "../coffees/coffees";
import { Pane } from "../kit/pane";
import { Dot, Hint, Num, PartsBar, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { PLACE_COLORS, whole } from "./parts";
import { type Part, partsOf, SPANS, type Span } from "./spans";
import { Turn } from "./week";

type Sales = NonNullable<AnswerOf<typeof getSales>["page"]>;
/** What was sold, and at which place (6.4). */
export function SalesPage() {
  const { shop, can } = useShop();
  const [span, setSpan] = useState<Span>("week");
  const [at, setAt] = useState(0);
  const isTwo = useShape() === "wide";
  const of = useAsk(
    getSales,
    { params: { shop }, query: span === "year" ? { weeks: "52" } : { weeks: "13" } },
    { keep: true, fresh: 300 },
  );
  const page = of.data?.page ?? null;
  const parts = page ? partsOf(page.rows, span) : [];
  const part = parts[Math.min(at, Math.max(0, parts.length - 1))];
  const coffees = page?.coffees ? <ByCoffee coffees={page.coffees} weeks={page.weeks} /> : null;
  return (
    <Pane
      title="Sales"
      home={paths.numbers}
      gap={14}
      wide
      onRefresh={() => of.refetch()}
      {...(isTwo && coffees ? { aside: coffees } : {})}
    >
      <Segments
        label="How long"
        options={SPANS}
        value={span}
        onChange={(next) => {
          setSpan(next);
          setAt(0);
        }}
      />
      <Loaded of={of} needs="Your sales">
        {() =>
          part ? (
            <>
              <Sum
                part={part}
                older={parts[at + 1] ? String(at + 1) : null}
                newer={at > 0 ? String(at - 1) : null}
                onTurn={(to) => setAt(Number(to))}
                span={span}
              />
              {isTwo ? null : coffees}
            </>
          ) : (
            <Rows inset={62}>
              <Row
                title="Nothing stands here yet."
                sub="It begins with the first week that we know"
                picture={<Tile icon="chart" />}
                {...(can.manager ? { to: paths.web("/review/start") } : {})}
              />
            </Rows>
          )
        }
      </Loaded>
    </Pane>
  );
}

function Sum({
  part: p,
  older,
  newer,
  onTurn,
  span,
}: {
  readonly part: Part;
  readonly older: string | null;
  readonly newer: string | null;
  readonly onTurn: (to: string) => void;
  readonly span: Span;
}) {
  const isPhone = useShape() === "phone";
  const scale = useScale();
  // Nothing at all, and something is missing: that is no zero.
  const isKnown = p.isComplete || p.cents > 0;
  return (
    <>
      <Box row wrap at="end" spread="between" gap={12}>
        <Box gap={0}>
          <T k="small" tone="soft">
            {`${w.daysInFull(p.from, p.until)}${isKnown && !p.isComplete ? ", at least" : ""}`}
          </T>
          <Num size={isPhone ? 56 : 110 * scale}>{isKnown ? whole(p.cents) : "?"}</Num>
        </Box>
        <Turn older={older} newer={newer} onTurn={onTurn} what={span} />
      </Box>
      {p.places.length > 0 ? (
        <>
          <PartsBar
            h={18}
            parts={p.places.map((x) => ({ key: x.place, part: x.cents, color: PLACE_COLORS[x.place] }))}
          />
          <Rows>
            {p.places.map((x) => (
              <Row
                key={x.place}
                title={w.placeName(x.place)}
                end={whole(x.cents)}
                picture={<Dot color={PLACE_COLORS[x.place]} size={12} />}
              />
            ))}
          </Rows>
        </>
      ) : null}
      <Hint>
        {p.isComplete
          ? "Your own places you typed or connected. Eight Blocks comes from us."
          : "Some places have no number yet. You can type those of last week on the first page of the numbers."}
      </Hint>
    </>
  );
}

function ByCoffee({
  coffees,
  weeks,
}: {
  readonly coffees: NonNullable<Sales["coffees"]>;
  readonly weeks: number;
}) {
  const { can } = useShop();
  const { data } = useCoffees();
  const known = coffees.filter((c) => c.cents > 0);
  if (known.length === 0) return null;
  return (
    <Box gap={10}>
      <Box row wrap at="end" spread="between" gap={10} style={{ rowGap: 0 }}>
        <T k="h2">By coffee</T>
        <T k="small" tone="soft">
          {weeks === 13 ? "In three months" : `In ${weeks} weeks`}
        </T>
      </Box>
      <Card p={0}>
        <Rows inset={78}>
          {known.map((c) => {
            const look = data?.coffees.find((x) => x.id === c.id)?.look;
            return (
              <Row
                key={c.id}
                title={w.shortCoffee(c.name)}
                end={whole(c.cents)}
                picture={<Thumb look={look ?? { color: "straw", bag: null }} size={46} />}
                {...(can.manager ? { to: paths.price(c.id) } : {})}
              />
            );
          })}
        </Rows>
      </Card>
    </Box>
  );
}
