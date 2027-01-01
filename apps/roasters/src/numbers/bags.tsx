import { type AnswerOf, getBags } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { BagPicture, Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { useCoffees } from "../coffees/coffees";
import { Pane } from "../kit/pane";
import { PartsBar, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";

type Bags = AnswerOf<typeof getBags>;

/** So many bags stand beside each other on a tablet that lies. Whatever leaves less than these stands below them in lines. */
const MOST_BARS = 8;

/** Which coffee leaves how much, side by side (6.5). */
export function BagsPage() {
  const { shop, can } = useShop();
  const of = useAsk(getBags, { params: { shop } }, { keep: true, fresh: 300 });
  return (
    <Pane
      title="What each bag leaves"
      sub="Price, less beans, bag, card and fees. At your counter, without rent and wages."
      home={paths.numbers}
      gap={14}
      wide
      onRefresh={() => of.refetch()}
    >
      <Loaded of={of} needs="What each bag leaves">
        {(page) =>
          page.coffees.length > 0 ? (
            <Shown page={page} />
          ) : (
            <Rows inset={62}>
              <Row
                title="We do not know yet."
                sub={
                  can.manager
                    ? "Type what your green coffee costs, and it stands here"
                    : "Nobody has said what the green coffee costs"
                }
                picture={<Tile icon="chart" />}
                {...(can.manager ? { to: paths.web("/review/start/beans") } : {})}
              />
            </Rows>
          )
        }
      </Loaded>
    </Pane>
  );
}

function Shown({ page: p }: { readonly page: Bags }) {
  const { c } = useLook();
  const { can } = useShop();
  const { data } = useCoffees();
  const isWide = useShape() === "wide";
  const scale = useScale();
  const all = p.coffees
    .flatMap((x) => {
      const way = x.ways.find((y) => y.way === "counter") ?? x.ways[0];
      const look = data?.coffees.find((y) => y.id === x.id)?.look ?? { color: "straw" as const, bag: null };
      return way ? [{ id: x.id, name: x.word, price: way.price, left: way.left, look }] : [];
    })
    .sort((a, b) => b.left - a.left);
  const priceOf = (id: string) => (can.manager ? { to: paths.price(id) } : {});
  const [bars, lines] = isWide ? [all.slice(0, MOST_BARS), all.slice(MOST_BARS)] : [[], all];
  const most = Math.max(1, ...all.map((x) => x.left));
  const u = p.usual;
  const high = 250 * scale;
  return (
    <>
      {bars.length > 0 ? (
        <Box row at="end" gap={12} pt={12}>
          {bars.map((x) => (
            <Press key={x.id} {...priceOf(x.id)} feel="card" style={{ flex: 1, gap: 8 }}>
              <T center w={500} style={{ fontSize: 24 * scale, lineHeight: 30 * scale }}>
                {w.usd(x.left)}
              </T>
              <View
                style={{
                  height: Math.max(90, (Math.max(0, x.left) / most) * high),
                  borderRadius: 22,
                  backgroundColor: fieldOf(x.look.color).field,
                  alignItems: "center",
                  justifyContent: "flex-end",
                  overflow: "hidden",
                }}
              >
                <BagPicture look={x.look} height={Math.min(130 * scale, 118)} />
              </View>
              <Box>
                <T center w={600} lines={2} k="small">
                  {x.name}
                </T>
                <T center k="small" tone="soft">
                  {`of ${w.price(x.price)}`}
                </T>
              </Box>
            </Press>
          ))}
        </Box>
      ) : null}
      {lines.length > 0 ? (
        <Rows inset={80}>
          {lines.map((x) => (
            <Row
              key={x.id}
              title={x.name}
              sub={`of ${w.price(x.price)}`}
              picture={<Thumb look={x.look} size={48} />}
              end={w.usd(x.left)}
              {...priceOf(x.id)}
            />
          ))}
        </Rows>
      ) : null}
      {u?.bagsForShop ? (
        <Card gap={10}>
          <Box gap={2}>
            <T k="card">{`${w.count(u.bagsForShop, "bag")} a week pay for the shop.`}</T>
            <T k="small" tone="soft">
              {u.bags >= u.bagsForShop
                ? `Everything after that is yours. You sell about ${u.bags} a week.`
                : `You sell about ${u.bags} a week.`}
            </T>
          </Box>
          <PartsBar
            parts={[
              { key: "shop", part: Math.min(u.bags, u.bagsForShop), color: "#7B8894" },
              { key: "yours", part: Math.max(0, u.bags - u.bagsForShop), color: c.blue },
              { key: "missing", part: Math.max(0, u.bagsForShop - u.bags), color: c.faint },
            ]}
          />
        </Card>
      ) : null}
      {p.unknown.length > 0 ? (
        <Rows inset={62}>
          <Row
            title={`${w.list(p.unknown.map(w.shortCoffee))} ${p.unknown.length === 1 ? "is" : "are"} not in it`}
            sub="Nobody has said what the green costs"
            picture={<Tile icon="bean" />}
            {...(can.manager ? { to: paths.web("/review/start/beans") } : {})}
          />
        </Rows>
      ) : null}
    </>
  );
}
