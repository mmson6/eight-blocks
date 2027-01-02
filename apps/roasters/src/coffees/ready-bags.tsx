import { type CoffeeSheet, setReadyBags } from "@eightblocks/contracts";
import { type ApiError, ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Choice, Step, Tile } from "../kit/parts";
import { TypedNum } from "../kit/typed-num";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { renewCoffees, useCoffee } from "./coffees";

/** Bags that are roasted already, for somebody who comes today (5.4). */
export function ReadyBagsSheet() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const of = useCoffee(id);
  if (!of.data)
    return (
      <Sheet title="Ready bags">
        <StillComing of={[of]} />
      </Sheet>
    );
  if (of.data.sizes.length === 0)
    return (
      <Sheet title="Ready bags">
        <T k="body">Give it a size and a price first.</T>
      </Sheet>
    );
  return <Count coffee={of.data} />;
}

export const MOST_READY = 500;
/** "today", "yesterday", "Tuesday": a ready bag is never older than a few days. */
const lateOn = (day: string, today: string): string =>
  day === today ? "today" : day === w.plusDays(today, -1) ? "yesterday" : w.nearDay(day, today);
const sayWhy = (error: ApiError, days: number): string | null =>
  error.details.why === "not_yet"
    ? "The roast is in the future. Choose the day on which they were roasted."
    : error.details.why === "stopped"
      ? "You stopped this roast. Nobody can buy a bag of it, unless you say that the coffee is fine again."
      : error.details.why === "too_old"
        ? `These are older than ${w.daysLong(days)}, so they cannot go on sale here.`
        : null;

function Count({ coffee: c }: { readonly coffee: CoffeeSheet }) {
  const { shop, work } = useShop();
  const back = useBack(paths.coffees);
  const { busy, wrong, run } = usePress();
  const days = work.promises.readyDays;
  const [sizeId, setSizeId] = useState(
    () => (c.sizes.find((s) => s.ready) ?? w.mainSize(c) ?? c.sizes[0])?.id ?? "",
  );
  const size = c.sizes.find((s) => s.id === sizeId) ?? c.sizes[0];
  const has = size?.ready ?? null;
  const [typed, setTyped] = useState<{ readonly of: string; readonly n: number } | null>(null);
  const n = typed?.of === sizeId ? typed.n : (has?.bags ?? 0);
  /** Most of them are left over from the last roast. */
  const weekdays = c.allDays.filter((d) => c.days.includes(d.id)).map((d) => d.weekday);
  const lately = Array.from({ length: days }, (_, i) => w.plusDays(work.today, -i));
  const guess = lately.find((d) => weekdays.includes(new Date(`${d}T12:00:00Z`).getUTCDay())) ?? work.today;
  const [on, setOn] = useState<string | null>(null);
  const roastedOn = on ?? has?.roastedOn ?? guess;
  const [isOpen, setIsOpen] = useState(false);
  if (!size) return null;
  const name = w.shortCoffee(c.name);
  const save = () =>
    run(
      async (key) => {
        const { bags } = await ask(
          setReadyBags,
          { params: { shop }, body: { size: size.id, bags: n, saw: has?.bags ?? 0, roastedOn } },
          { key },
        );
        await renewCoffees();
        feel.done();
        say(
          bags === 0
            ? "No ready bag is on your page now."
            : bags === n
              ? `${w.sentence(w.count(bags, "bag"))} of ${name} ${bags === 1 ? "is" : "are"} on your page.`
              : `Somebody has just bought one. ${w.sentence(w.count(bags, "bag"))} ${bags === 1 ? "is" : "are"} left.`,
        );
        back();
      },
      (error) => sayWhy(error, days),
    );
  const step = (by: number) => {
    feel.tick();
    setTyped({ of: sizeId, n: Math.max(0, Math.min(MOST_READY, n + by)) });
  };
  return (
    <Sheet
      title="Ready bags"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={n === 0 && !has} onPress={() => void save()}>
            {n > 0
              ? `Put ${w.count(n, "bag")} on your page`
              : has
                ? "Nothing is left"
                : "Put bags on your page"}
          </Button>
        </>
      }
    >
      <T k="h2">Roasted extra? Sell it today.</T>
      {c.sizes.length > 1 ? (
        <Segments
          label="Size"
          options={c.sizes.map((s) => ({ key: s.id, name: s.label }))}
          value={sizeId}
          onChange={setSizeId}
        />
      ) : null}
      <Card>
        <Box row wrap gap={14} spread="center">
          <Thumb look={c.look} />
          <Box flex gap={1} style={{ minWidth: 170 }}>
            <T k="row" w={600}>
              {name}
            </T>
            <T k="rowSub" tone="soft">
              {`${w.usd(size.cents)}, ${w.grind("whole_bean").toLowerCase()}`}
            </T>
          </Box>
          <Box row gap={10}>
            <Step sign="minus" label="One bag less" size={48} off={n === 0} onPress={() => step(-1)} />
            <TypedNum
              value={String(n)}
              label="Ready bags"
              size={38}
              width={74}
              onChange={(to) => setTyped({ of: sizeId, n: Math.min(MOST_READY, Math.round(to)) })}
            />
            <Step sign="plus" label="One bag more" size={48} off={n >= MOST_READY} onPress={() => step(1)} />
          </Box>
        </Box>
      </Card>
      <Rows inset={62}>
        <Unfold
          title={`Roasted ${lateOn(roastedOn, work.today)}`}
          sub={w.dateName(roastedOn)}
          picture={<Tile icon="calendar" />}
          isOpen={isOpen}
          onPress={() => setIsOpen(!isOpen)}
          flush
        >
          {lately.map((d) => (
            <Row
              key={d}
              title={w.sentence(lateOn(d, work.today))}
              end={w.monthDay(d)}
              on={d === roastedOn}
              unmarked
              picture={<Choice on={d === roastedOn} />}
              onPress={() => {
                feel.tick();
                setOn(d);
                setIsOpen(false);
              }}
            />
          ))}
        </Unfold>
        <Row
          title={`On your page until ${w.dateName(w.plusDays(roastedOn, days))}`}
          sub={`Then it comes off by itself, ${w.daysLong(days)} old`}
          picture={<Tile icon="clock" />}
        />
      </Rows>
    </Sheet>
  );
}
