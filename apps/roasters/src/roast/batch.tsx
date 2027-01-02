import { type BatchBecause, changeBatch, getBatch, getRoast, getRoastLog } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Pane } from "../kit/pane";
import { Num, Tile } from "../kit/parts";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { lossSays, oddWeight, usualSays } from "./plan";

const WHY: readonly (readonly [BatchBecause, string])[] = [
  ["darker", "Darker on purpose"],
  ["scale", "The scale was wrong"],
  ["got_away", "It got away from us"],
];
const minutesSay = (at: number): string => w.clock(at);

/** One batch of the log: what it lost, who got it, and why (4.20). */
export function BatchPage({ id = "" }: { readonly id?: string }) {
  return (
    <Pane title="One batch" home={paths.roastLog} gap={14} long>
      <BatchFacts id={id} />
    </Pane>
  );
}

/** The same beside the log on a tablet. */
export function BatchFacts({ id }: { readonly id: string }) {
  const { shop, work } = useShop();
  const batch = useAsk(getBatch, { params: { shop, id } }, { fresh: 15 });
  const { busy, wrong, run } = usePress();
  const [green, setGreen] = useTyped(`batch/${id}/green`, "");
  const [out, setOut] = useTyped(`batch/${id}/out`, "");
  const [note, setNote] = useTyped(`batch/${id}/note`, "");
  const [open, setOpen] = useState<"why" | "again" | null>(green || out ? "again" : note ? "why" : null);
  const go = useGo();
  /** A weight that cannot be right is asked about once (rule 26). */
  const [asked, setAsked] = useState<string | null>(null);
  /** It is still in the shop and nobody has bought it, so nobody has to hear of it. The next page says what is missing without it (rule 17). */
  const leaveOut = (on: string, coffee: string) =>
    run(async () => {
      await ask(changeBatch, { params: { shop, id }, body: { because: "got_away" } });
      await renew(getBatch, getRoastLog, getRoast);
      say("Nobody gets it, and nobody hears anything.");
      go(paths.short(on, coffee));
    });
  const change = (body: { greenLb?: number; roastedLb?: number; because?: BatchBecause; note?: string }) =>
    run(async () => {
      await ask(changeBatch, { params: { shop, id }, body });
      await renew(getBatch, getRoastLog);
      setGreen("");
      setOut("");
      setNote("");
      setOpen(null);
      say("It is in the log. What stood there before stays readable.");
    });
  return (
    <Loaded of={batch} needs="This batch">
      {(b) => {
        const [greenLb, outLb] = [
          w.poundsOf(green || b.greenLb.toFixed(2)),
          w.poundsOf(out || b.roastedLb.toFixed(2)),
        ];
        const loss = greenLb && outLb ? lossSays(greenLb, outLb, b.range) : null;
        const isTyped = green !== "" || out !== "";
        const odd =
          greenLb && outLb && loss?.is !== "wrong"
            ? oddWeight({ greenLb, roastedLb: outLb, planGrams: null, usual: b.range, unit: "lb" })
            : null;
        const isAsking = odd !== null && asked === odd;
        return (
          <Box gap={14}>
            <Box gap={2}>
              <T k="h2">{`${w.shortCoffee(b.coffee)}, batch ${b.number}`}</T>
              <T tone="soft">{`${w.longDay(b.on)}, ${minutesSay(b.at)}. ${b.greenLb.toFixed(2)} lb in, ${b.roastedLb.toFixed(2)} lb out${b.by ? `, ${w.byWhom(b.by)}` : ""}`}</T>
            </Box>
            <Box row at="end" gap={12} wrap>
              <Num
                size={70}
                color={b.tooMuch ? "#B3261E" : undefined}
              >{`${(b.lossBps / 100).toFixed(1)}%`}</Num>
              <T tone="soft" style={{ paddingBottom: 10, flexShrink: 1 }}>
                {`lost. ${b.range ? `Usual is ${usualSays(b.range)}` : "After six batches we know what is usual"}`}
              </T>
            </Box>
            {b.was ? (
              <T k="small" tone="soft">
                {`Weighed again. Before that it said ${b.was.greenLb.toFixed(2)} lb in, ${b.was.roastedLb.toFixed(2)} lb out.`}
              </T>
            ) : null}
            <Wrong>{wrong}</Wrong>
            <Rows inset={62}>
              <Row
                title={
                  b.people.length === 0
                    ? "Nobody here got it"
                    : `${w.sentence(w.count(b.people.length, "person", "people"))} here got it`
                }
                sub={
                  b.people.length > 0
                    ? `${b.people.slice(0, 3).join(", ")}${b.people.length > 3 ? `, and ${b.people.length - 3} more` : ""}`
                    : undefined
                }
                picture={<Tile icon="people" />}
              />
              <Unfold
                title={WHY.find(([key]) => key === b.because)?.[1] ?? b.note ?? "Say why it was different"}
                sub={b.because || b.note ? "Your note. Tap to change it" : undefined}
                picture={<Tile icon="pen" />}
                isOpen={open === "why"}
                onPress={() => setOpen(open === "why" ? null : "why")}
              >
                <Box gap={10}>
                  <Rows>
                    {WHY.map(([key, says]) => (
                      <Row
                        key={key}
                        title={says}
                        on={b.because === key}
                        onPress={() => change({ because: key })}
                      />
                    ))}
                  </Rows>
                  <Fields>
                    <Field
                      name="In your words"
                      value={note || (b.note ?? "")}
                      onChange={setNote}
                      maxLength={500}
                      named
                      tall={70}
                    />
                  </Fields>
                  <Button
                    small
                    kind="soft"
                    off={note.trim().length === 0}
                    busy={busy}
                    onPress={() => change({ note: note.trim() })}
                  >
                    Save the note
                  </Button>
                </Box>
              </Unfold>
              {b.mayWeighAgain ? (
                <Unfold
                  title="Weigh it again"
                  sub={b.on === work.today ? "Until this evening" : "Only whoever leads the shop"}
                  picture={<Tile icon="scale" />}
                  isOpen={open === "again"}
                  onPress={() => setOpen(open === "again" ? null : "again")}
                >
                  <Box gap={10}>
                    <Fields>
                      <Field
                        name="Green in, lb"
                        value={green || b.greenLb.toFixed(2)}
                        onChange={setGreen}
                        inputMode="decimal"
                        maxLength={9}
                      />
                      <Field
                        name="Roasted out, lb"
                        value={out || b.roastedLb.toFixed(2)}
                        onChange={setOut}
                        inputMode="decimal"
                        maxLength={9}
                      />
                    </Fields>
                    {isTyped && loss ? (
                      <T k="small" tone={loss.is === "wrong" || isAsking ? "danger" : "soft"} role="status">
                        {isAsking ? odd : loss.says}
                      </T>
                    ) : null}
                    <Button
                      small
                      off={!loss || loss.is === "wrong"}
                      busy={busy}
                      onPress={() =>
                        odd && !isAsking
                          ? setAsked(odd)
                          : change({ greenLb: greenLb ?? 0, roastedLb: outLb ?? 0 })
                      }
                    >
                      {isAsking ? "Yes, save both" : "Save both weights"}
                    </Button>
                  </Box>
                </Unfold>
              ) : null}
            </Rows>
            {b.people.length > 0 || b.on !== work.today ? (
              <Button kind="dangerSoft" to={paths.stopBatch(b.coffeeId, b.on)}>
                Take it off sale
              </Button>
            ) : b.because === "got_away" ? (
              <Button kind="soft" to={paths.short(b.on, b.coffeeId)}>
                What is missing without it
              </Button>
            ) : (
              <Button kind="dangerSoft" busy={busy} onPress={() => void leaveOut(b.on, b.coffeeId)}>
                Nobody gets this batch
              </Button>
            )}
          </Box>
        );
      }}
    </Loaded>
  );
}
