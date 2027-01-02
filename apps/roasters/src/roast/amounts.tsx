import { getRoast, type RoastPlan, setExtra } from "@eightblocks/contracts";
import { batchesFor } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Num, Step, Swatch } from "../kit/parts";
import { TypedNum } from "../kit/typed-num";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useRoast } from "./day";
import { inPounds, lbOf } from "./plan";

type Coffee = RoastPlan["coffees"][number];
type Extra = Coffee["extra"];
/** Half a ton. Nobody here roasts more of one coffee on a day, and more is a slip of a finger. */
const MOST = 500_000;
const LINES = [
  ["website", "Your website"],
  ["wholesale", "Your other cafés"],
  ["shelf", "For your shelf"],
] as const satisfies readonly (readonly [keyof Extra, string])[];

/** More or less of a coffee, for bags of their own (4.3). What people ordered here is fixed. Without a coffee: another one. */
export function AmountsSheet() {
  const { on = "next", coffee } = useLocalSearchParams<{ on: string; coffee?: string }>();
  const { of, plan } = useRoast(on);
  const [added, setAdded] = useState<string | null>(null);
  if (!plan)
    return (
      <Sheet title="Roast more or less">
        <StillComing of={[of]} />
      </Sheet>
    );
  const id = coffee ?? added;
  const found = plan.coffees.find((c) => c.id === id);
  const other = plan.addable.find((c) => c.id === id);
  if (found)
    return <Amounts plan={plan} id={found.id} name={found.name} coffee={found} step={found.stepGrams} />;
  if (other)
    return <Amounts plan={plan} id={other.id} name={other.name} coffee={null} step={other.stepGrams} />;
  return (
    <Sheet title="Another coffee">
      <T tone="soft">For bags of your own. Nobody has ordered it here for this roast.</T>
      <Rows>
        {plan.addable.map((c) => (
          <Row key={c.id} title={c.name} onPress={() => setAdded(c.id)} />
        ))}
      </Rows>
      {plan.addable.length === 0 ? <T tone="soft">Every coffee of yours is in it already.</T> : null}
    </Sheet>
  );
}

function Amounts({
  plan,
  id,
  name,
  coffee,
  step,
}: {
  readonly plan: RoastPlan;
  readonly id: string;
  readonly name: string;
  readonly coffee: Coffee | null;
  /** The smallest bag that they sell. */
  readonly step: number;
}) {
  const { shop, work } = useShop();
  const back = useBack(paths.roast);
  const { busy, wrong, run } = usePress();
  const [extra, setExtraTo] = useState<Extra>(coffee?.extra ?? { website: 0, wholesale: 0, shelf: 0 });
  const fixed = coffee ? coffee.hereGrams + coffee.businessGrams : 0;
  const grams = fixed + extra.website + extra.wholesale + extra.shelf;
  const green = coffee && coffee.lossBps < 10_000 ? grams / (1 - coffee.lossBps / 10_000) : null;
  const machine = plan.machine;
  const batches = green && machine ? batchesFor(lbOf(green), machine.largestLb, machine.smallestLb) : null;
  const save = () =>
    run(async () => {
      await ask(setExtra, {
        params: { shop, id: plan.id },
        body: {
          product: id,
          website: Math.round(extra.website),
          wholesale: Math.round(extra.wholesale),
          shelf: Math.round(extra.shelf),
        },
      });
      await renew(getRoast);
      back();
    });
  return (
    <Sheet
      title={name}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Box row gap={16}>
            <Box flex>
              <T w={600} style={{ fontSize: 20, lineHeight: 26 }}>{`${inPounds(grams)} roasted`}</T>
              {batches && batches.count > 0 ? (
                <T k="small" tone="soft">
                  {`${w.count(batches.count, "batch", "batches")} of ${batches.eachLb.toFixed(1)} lb green`}
                </T>
              ) : green ? (
                <T k="small" tone="soft">{`${lbOf(green).toFixed(1)} lb green`}</T>
              ) : null}
            </Box>
            <Box style={{ minWidth: 150 }}>
              <Button large busy={busy} onPress={save}>
                Save
              </Button>
            </Box>
          </Box>
        </>
      }
    >
      <Box row gap={12}>
        {coffee ? <Swatch color={coffee.look.color} w={10} h={30} /> : null}
        <T tone="soft" flex>
          {`The roast on ${w.longDay(plan.on)}${plan.on === work.today ? ", today" : ""}`}
        </T>
      </Box>
      <Rows>
        {coffee ? (
          <Box key="here" row gap={12} px={18} py={14}>
            <Box flex>
              <T w={600}>Ordered here</T>
              <T k="small" tone="soft">
                {`${w.count(coffee.bags, "bag")}${coffee.businessGrams > 0 ? `, and ${inPounds(coffee.businessGrams)} for cafés` : ""}. ${coffee.bags === 1 && coffee.businessGrams === 0 ? "That is fixed" : "They are fixed"}`}
              </T>
            </Box>
            <Num size={30}>{(fixed / 453.592_37).toFixed(2)}</Num>
            <T tone="soft">lb</T>
          </Box>
        ) : null}
        {LINES.map(([key, says]) => {
          const last = coffee?.lastTime?.[key] ?? null;
          // "For your shelf" says it itself.
          const words = says.toLowerCase().replace(/^for /, "");
          const now = extra[key];
          // Counted from what stands there by then: a finger can be faster than the page.
          const set = (to: (was: number) => number) =>
            setExtraTo((was) => ({ ...was, [key]: Math.min(MOST, Math.max(0, to(was[key]))) }));
          return (
            <Box key={key} row wrap gap={12} px={18} py={12} style={{ rowGap: 8 }}>
              <Box flex style={{ minWidth: 120 }}>
                <T w={600}>{says}</T>
                <T k="small" tone="soft">
                  {last === null
                    ? "In bags of yours"
                    : last > 0
                      ? `Last time ${inPounds(last)}`
                      : "Last time none"}
                </T>
              </Box>
              <Box row gap={10}>
                <Step
                  sign="minus"
                  label={`Less for ${words}`}
                  size={50}
                  off={now <= 0}
                  onPress={() => set((was) => was - step)}
                />
                <TypedNum
                  value={lbOf(now).toFixed(2)}
                  label={`Pounds for ${words}`}
                  size={28}
                  width={84}
                  onChange={(pounds) => set(() => Math.round(pounds * 453.592_37))}
                />
                <Step
                  sign="plus"
                  label={`More for ${words}`}
                  size={50}
                  off={now >= MOST}
                  onPress={() => set((was) => was + step)}
                />
              </Box>
            </Box>
          );
        })}
      </Rows>
      <T k="note" tone="soft">
        {`One step is one bag of ${inPounds(step)}. The green coffee is worked out from what this coffee usually loses.`}
      </T>
    </Sheet>
  );
}
