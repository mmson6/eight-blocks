import { type AnswerOf, getRoastLog, listShopCoffees } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { SearchBox } from "@eightblocks/phone/kit/search-box";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { type ReactNode, useState } from "react";
import { Share, View } from "react-native";
import { useChosenInside } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Swatch, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { Empty } from "../orders/lists";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { BatchFacts } from "./batch";

type Log = AnswerOf<typeof getRoastLog>;
type One = Log["batches"][number];
const SOME = 40;

/** Everything that went in, and what came out: the newest first (4.14). */
export function RoastLogPage() {
  const { shop, work } = useShop();
  const shape = useShape();
  const log = useAsk(getRoastLog, { params: { shop }, query: {} }, { keep: true, fresh: 30 });
  const coffees = useAsk(listShopCoffees, { params: { shop } }, { keep: true, fresh: 300 });
  const [words, setWords] = useState("");
  const [searches, setSearches] = useState(false);
  const [most, setMost] = useState(SOME);
  const [chosen, setChosen] = useState<string | null>(null);
  useChosenInside("roast", chosen ? paths.batch(chosen) : null);
  // Five columns need small letters.
  const isPhone = useLook().large || shape === "phone";
  const colorOf = (id: string) => coffees.data?.coffees.find((c) => c.id === id)?.look.color ?? "straw";
  const q = words.trim().toLowerCase();
  const found = (log.data?.batches ?? []).filter(
    (b) => !q || b.coffee.toLowerCase().includes(q) || w.longDay(b.on).toLowerCase().includes(q),
  );
  const shown = found.slice(0, most);
  const days = [...new Set(shown.map((b) => b.on))];
  const range = (b: One) => (log.data?.dots.find((d) => d.id === b.id)?.odd ?? false) || b.because !== null;
  const asFile = () => {
    const rows = found.map((b) =>
      [
        b.on,
        clock(b.at),
        b.coffee,
        b.number,
        b.greenLb.toFixed(2),
        b.roastedLb.toFixed(2),
        (b.lossBps / 100).toFixed(1),
        b.note ?? "",
      ]
        .map((x) => `"${String(x).replaceAll('"', '""')}"`)
        .join(","),
    );
    void Share.share({
      title: "Roast log",
      message: ["Day,Time,Coffee,Batch,Green lb,Roasted lb,Lost %,Note", ...rows].join("\n"),
    }).catch(() => undefined);
  };
  const first = chosen ?? shown[0]?.id ?? null;
  const list = (
    <Loaded of={log} needs="The roast log">
      {() => (
        <Box gap={isPhone ? 14 : 0}>
          {found.length === 0 ? (
            <Empty title={q ? "Nothing with these letters." : "Nothing is weighed yet."}>
              {q ? "Try the name of a coffee, or a day." : "Your first batch appears here when you weigh it."}
            </Empty>
          ) : isPhone ? (
            days.map((on) => (
              <Rows key={on} title={w.longDay(on)} inset={42}>
                {shown
                  .filter((b) => b.on === on)
                  .map((b) => (
                    <Row
                      key={b.id}
                      strong
                      title={`${w.shortCoffee(b.coffee)}, batch ${b.number}`}
                      sub={`${b.greenLb.toFixed(2)} → ${b.roastedLb.toFixed(2)} lb${b.isCorrected ? ". Weighed again" : ""}`}
                      end={`−${(b.lossBps / 100).toFixed(1)}%`}
                      picture={<Swatch color={colorOf(b.coffeeId)} />}
                      to={paths.batch(b.id)}
                    />
                  ))}
              </Rows>
            ))
          ) : (
            <Card>
              <Line isHead cells={HEADS} />
              {days.map((on) => (
                <View key={on}>
                  <T k="small" tone="soft" style={{ paddingVertical: 8, paddingHorizontal: 6 }}>
                    {w.longDay(on)}
                  </T>
                  {shown
                    .filter((b) => b.on === on)
                    .map((b) => (
                      <Line
                        key={b.id}
                        cells={[
                          w.shortCoffee(b.coffee),
                          String(b.number),
                          b.greenLb.toFixed(2),
                          b.roastedLb.toFixed(2),
                          `${(b.lossBps / 100).toFixed(1)}%`,
                        ]}
                        color={colorOf(b.coffeeId)}
                        isOdd={range(b)}
                        on={b.id === first}
                        onPress={() => setChosen(b.id)}
                      />
                    ))}
                </View>
              ))}
            </Card>
          )}
          {found.length > most ? (
            <Button kind="soft" small onPress={() => setMost(most + SOME)}>
              Show more
            </Button>
          ) : null}
        </Box>
      )}
    </Loaded>
  );
  return (
    <Pane
      title="Roast log"
      home={paths.roast}
      wide
      long
      gap={14}
      right={
        <>
          <Round icon="scale" label="Weigh a batch" to={paths.roast} />
          <Round icon="search" label="Find a batch" onPress={() => setSearches(!searches)} />
        </>
      }
      aside={
        shape === "wide" && first ? (
          <Card gap={12}>
            <BatchFacts key={first} id={first} />
          </Card>
        ) : undefined
      }
    >
      {searches ? (
        <SearchBox value={words} onChange={setWords} says="A coffee, or a day" most={60} autoFocus />
      ) : null}
      {list}
      {found.length > 0 ? (
        <Rows inset={62}>
          <Row
            title="Send the log"
            sub={`For an inspector, or your accountant. ${w.sentence(w.count(found.length, "batch", "batches"))}, in ${w.shortShop(work.name)}`}
            picture={<Tile icon="share" />}
            onPress={asFile}
          />
        </Rows>
      ) : null}
    </Pane>
  );
}
const clock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const HEADS = ["Coffee", "Batch", "In", "Out", "Lost"] as const;
const WIDTHS = [2.6, 0.8, 1, 1, 1] as const;
function Line({
  cells,
  color,
  isHead = false,
  isOdd = false,
  on = false,
  onPress,
}: {
  readonly cells: readonly string[];
  readonly color?: string;
  readonly isHead?: boolean;
  readonly isOdd?: boolean;
  readonly on?: boolean;
  readonly onPress?: () => void;
}): ReactNode {
  const { c } = useLook();
  const inside = cells.map((text, i) => (
    <View
      key={HEADS[i]}
      style={{ flex: WIDTHS[i] ?? 1, flexDirection: "row", alignItems: "center", gap: 10 }}
    >
      {i === 0 && color ? <Swatch color={color} w={6} h={22} /> : null}
      <T
        k={isHead ? "small" : "row"}
        flex
        right={i > 0}
        sums={i > 0}
        w={i === cells.length - 1 && !isHead ? 700 : i === 0 && !isHead ? 600 : 400}
        tone={isHead ? "soft" : isOdd && i === cells.length - 1 ? "danger" : "ink"}
      >
        {text}
      </T>
    </View>
  ));
  const look = {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: isHead ? 34 : 48,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: on ? c.fill : "transparent",
  } as const;
  return onPress ? (
    <Press feel="row" on={on || undefined} onPress={onPress} style={look}>
      {inside}
    </Press>
  ) : (
    <View style={look}>{inside}</View>
  );
}
