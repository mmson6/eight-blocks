import { addOwnProblem, getQuality, type InputOf } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Choices, Segments } from "@eightblocks/phone/kit/pick";
import { Press } from "@eightblocks/phone/kit/press";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { ScrollView } from "react-native";
import { useCoffees } from "../coffees/coffees";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";

type Wish = InputOf<typeof addOwnProblem>["body"];
/** What can happen while somebody stands there. "Late" is for the mail. */
const KINDS = w.OWN_PROBLEMS.filter((k) => k !== "late");

/** Something went wrong at their own counter (7.5): two taps now, and in summer they know what to fix. */
export function AddProblemSheet() {
  const { shop, work } = useShop();
  const { c } = useLook();
  const back = useBack(paths.problems);
  const { data: list } = useCoffees();
  const { busy, wrong, run } = usePress();
  const [kind, setKind] = useState<Wish["kind"] | null>(null);
  const [coffee, setCoffee] = useState<string | null>(null);
  const [solved, setSolved] = useState<Wish["solvedWith"]>("new_bag");
  const [typed, setTyped] = useState<string | null>(null);
  const coffees = (list?.coffees ?? []).filter((x) => x.sizes.length > 0);
  const chosen = coffees.find((x) => x.id === coffee);
  /** What the bag costs is what most of them give back. */
  const price = chosen ? w.mainSize(chosen)?.cents : undefined;
  const amount = typed ?? (price ? w.centsInField(price) : "");
  const cents = amount === "" ? 0 : w.centsTyped(amount);
  const save = () =>
    run(async () => {
      if (!kind || cents === null) return;
      await ask(addOwnProblem, {
        params: { shop },
        body: {
          place: "counter",
          on: work.today,
          kind,
          product: coffee,
          solvedWith: solved,
          costCents: solved === "money_back" ? cents : 0,
        },
      });
      await Promise.all([renewWork(), renew(getQuality)]);
      feel.done();
      say("Thank you. It counts in your pattern.");
      back();
    });
  return (
    <Sheet
      title="At your own counter"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={!kind || cents === null} onPress={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <T k="h2">What went wrong?</T>
      <Choices
        label="What went wrong?"
        options={KINDS.map((k) => ({ key: k, name: w.ownProblemKind(k) }))}
        value={kind}
        onChange={setKind}
      />
      {coffees.length > 0 ? (
        <>
          <T k="h2">Which coffee?</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Box row gap={8} role="radiogroup" aria-label="Which coffee?">
              {coffees.map((x) => {
                const on = x.id === coffee;
                return (
                  <Press
                    key={x.id}
                    role="radio"
                    on={on}
                    label={w.shortCoffee(x.name)}
                    round={18}
                    onPress={() => {
                      feel.tick();
                      setCoffee(on ? null : x.id);
                    }}
                    style={{
                      padding: 3,
                      borderWidth: 3,
                      borderRadius: 18,
                      borderColor: on ? c.ink : "transparent",
                    }}
                  >
                    <Thumb look={x.look} />
                  </Press>
                );
              })}
            </Box>
          </ScrollView>
          {chosen ? (
            <T k="small" tone="soft">
              {w.shortCoffee(chosen.name)}
            </T>
          ) : null}
        </>
      ) : null}
      <T k="h2">What did you do?</T>
      <Segments
        label="What did you do?"
        options={(Object.keys(w.PROBLEM_SOLVED) as Wish["solvedWith"][]).map((key) => ({
          key,
          name: w.PROBLEM_SOLVED[key],
        }))}
        value={solved}
        onChange={setSolved}
      />
      {solved === "money_back" ? (
        <Fields>
          <Field
            name="How much"
            value={amount}
            onChange={setTyped}
            keyboardType="decimal-pad"
            placeholder="22.00"
            maxLength={8}
          />
        </Fields>
      ) : null}
    </Sheet>
  );
}
