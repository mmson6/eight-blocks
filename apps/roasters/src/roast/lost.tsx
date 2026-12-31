import { Box } from "@eightblocks/phone/kit/box";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGo } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { forgetTypedAt } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { closeLast } from "../kit/beside";
import { Swatch } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useTap } from "../taps/use-tap";
import { useRoast } from "./day";
import { lossSays, usualSays } from "./plan";

/** One batch lost more than usual, and somebody says why before it is saved (4.5). */
export function LostSheet() {
  const o = useLocalSearchParams<{ on: string; coffee: string; batch: string; green: string; out: string }>();
  const { of, plan } = useRoast(o.on ?? "next");
  const { c } = useLook();
  const isPhone = useShape() === "phone";
  const back = useBack(paths.roast);
  const go = useGo();
  const { busy, wrong, run } = useTap();
  const coffee = plan?.coffees.find((x) => x.id === o.coffee);
  const [green, out, number] = [Number(o.green), Number(o.out), Number(o.batch)];
  if (!plan || !coffee || !(green > 0) || !(out > 0))
    return (
      <Sheet title="This batch">
        <StillComing of={[of]} />
      </Sheet>
    );
  const name = w.shortCoffee(coffee.name);
  const loss = lossSays(green, out, coffee.range);
  const range = coffee.range;
  const lostOz = Math.max(
    1,
    Math.round((green * (1 - (range?.highBps ?? coffee.lossBps) / 10_000) - out) * 16),
  );
  const save = async (because: "darker" | "got_away") => {
    const done = await run({
      what: "weigh",
      roast: plan.id,
      product: coffee.id,
      number,
      greenLb: green,
      roastedLb: out,
      because,
      note: null,
    });
    if (!done) return;
    // It was typed on the page below this one.
    forgetTypedAt(`weigh/${plan.on}/${coffee.id}/${number}/`);
    back();
    if (isPhone) back();
    else closeLast("roast");
    if (because === "got_away") go(paths.short(plan.on, coffee.id));
    else say("It is in the roast log, with your answer.");
  };
  // Both ends of the bar have some room around what is usual and what this one lost.
  const [least, most] = [
    Math.max(0, (range?.lowBps ?? 1000) - 500),
    Math.max((loss.bps ?? 0) + 250, (range?.highBps ?? 1500) + 500),
  ];
  const at = (bps: number) =>
    `${Math.max(0, Math.min(100, ((bps - least) / (most - least)) * 100))}%` as const;
  return (
    <Sheet title="More than usual">
      <Box row gap={12}>
        <Swatch color={coffee.look.color} w={10} h={34} />
        <T k="h1" flex>{`${name} lost ${((loss.bps ?? 0) / 100).toFixed(1)}%.`}</T>
      </Box>
      <T tone="soft">
        {`${range ? `Usual is ${usualSays(range)}. ` : ""}That is ${lostOz} oz of coffee that went up the chimney, or a scale that was not at zero.`}
      </T>
      {range && loss.bps !== null ? (
        <Card>
          <View style={{ height: 56 }} aria-hidden>
            <View
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 34,
                height: 8,
                borderRadius: 4,
                backgroundColor: c.fill,
              }}
            />
            <View
              style={{
                position: "absolute",
                left: at(range.lowBps),
                right: `${100 - Number.parseFloat(at(range.highBps))}%`,
                top: 32,
                height: 12,
                borderRadius: 6,
                backgroundColor: c.green,
                opacity: 0.6,
              }}
            />
            <View
              style={{
                position: "absolute",
                left: at(loss.bps),
                top: 28,
                width: 20,
                height: 20,
                marginLeft: -10,
                borderRadius: 10,
                backgroundColor: c.danger,
              }}
            />
          </View>
          <Box row spread="between">
            <T k="small" tone="soft">
              Green is usual
            </T>
            <T k="small" w={600} tone="danger">
              This one is red
            </T>
          </Box>
        </Card>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <T k="h3">What was it?</T>
      <Rows>
        <Row strong title="Roasted darker on purpose" busy={busy} onPress={() => void save("darker")} />
        <Row strong title="The scale was wrong" sub="Weigh again" onPress={back} />
        <Row
          strong
          title="It got away from us"
          sub="It does not get packed. Next you see what is missing"
          busy={busy}
          onPress={() => void save("got_away")}
        />
      </Rows>
      <T k="note" tone="soft">
        Whoever leads the shop gets a note with your answer.
      </T>
    </Sheet>
  );
}
