"use client";

import { type WeighPage, weighBatch } from "@eightblocks/contracts";
import { Button, Field, Grid, Inline, Muted, Note, Panel, Row, Select, Stack, State } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { poundsOf } from "./typed";

const lost = (bps: number): string => `${(bps / 100).toFixed(1)}%`;

/** Green in, roasted out, beside the roaster (Web 16.10). After each batch the next one is ready to be typed. */
export function Scale({
  shop,
  page: p,
  begin,
}: {
  readonly shop: string;
  readonly page: WeighPage;
  /** Somebody came from the card of this coffee in the roast plan. */
  readonly begin?: string | undefined;
}) {
  const router = useRouter();
  const first = useRef<HTMLDivElement>(null);
  const [coffeeId, setCoffee] = useState(
    (p.coffees.find((c) => c.id === begin) ?? p.coffees.find((c) => c.inRoast) ?? p.coffees[0])?.id ?? "",
  );
  const [green, setGreen] = useState("");
  const [roasted, setRoasted] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState<{
    readonly name: string;
    readonly bps: number;
    readonly tooMuch: boolean;
  } | null>(null);
  const { busy, wrong, run } = useCall();
  const coffee = p.coffees.find((c) => c.id === coffeeId);
  const into = poundsOf(green);
  const out = poundsOf(roasted);
  const greenWrong = into === null || into <= 0 ? "Type a weight, like 23.4." : null;
  const roastedWrong =
    out === null || out <= 0
      ? "Type a weight, like 19.1."
      : into !== null && out > into
        ? "More came out than went in. Please check both."
        : null;
  const bps =
    into !== null && out !== null && into > 0 && out > 0 && out <= into
      ? Math.round((1 - out / into) * 10_000)
      : null;
  const range = coffee?.range ?? null;
  const judged =
    bps === null
      ? null
      : range
        ? bps > range.highBps
          ? "more"
          : bps < range.lowBps
            ? "less"
            : "usual"
        : "unknown";
  if (!coffee) return null;
  return (
    <form
      style={{ maxWidth: 520 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (into === null || out === null || greenWrong || roastedWrong) return;
        void run(async () => {
          const a = await askApi(weighBatch, {
            params: { shop },
            body: {
              coffeeId: coffee.id,
              roastId: coffee.inRoast ? (p.roast?.id ?? null) : null,
              number: coffee.next,
              greenLb: into,
              roastedLb: out,
              note: note.trim() || null,
            },
          });
          setSaved({ name: coffee.name, bps: a.lossBps, tooMuch: a.tooMuch });
          setRoasted("");
          setNote("");
          setTried(false);
          router.refresh();
          first.current?.querySelector("input")?.focus();
        });
      }}
    >
      <Stack gap={18}>
        {saved ? (
          saved.tooMuch ? (
            <Note kind="look" title={`${saved.name} lost ${lost(saved.bps)}, more than it usually does`}>
              <span>
                It is saved. Look at the beans while they are warm, and at the end temperature.{" "}
                <Inline to={paths.shop(shop, "roasts/log", { coffee: coffee.id })}>Write down why</Inline>
              </span>
            </Note>
          ) : (
            <Note icon="check" title={`Saved: ${saved.name}, ${lost(saved.bps)} lost`} />
          )
        ) : null}
        <Select
          label="Coffee"
          value={coffee.id}
          onChange={(e) => {
            setCoffee(e.target.value);
            setGreen("");
            setRoasted("");
          }}
          options={p.coffees.map((c) => ({
            value: c.id,
            label: `${c.name}, batch ${c.next}${c.of === null ? "" : ` of ${c.of}`}`,
          }))}
        />
        <div ref={first}>
          <Grid cols={2} gap={14}>
            <Field
              label="Green in"
              help="Your scale knows only kilograms? Write 2.13 kg"
              inputMode="decimal"
              beside="lb"
              value={green}
              onChange={(e) => setGreen(e.target.value)}
              wrong={tried ? greenWrong : null}
            />
            <Field
              label="Roasted out"
              inputMode="decimal"
              beside="lb"
              value={roasted}
              onChange={(e) => setRoasted(e.target.value)}
              wrong={tried || (into !== null && out !== null && out > into) ? roastedWrong : null}
            />
          </Grid>
        </div>
        <Panel>
          <Row between gap={16} aria-live="polite">
            <span className="kept">
              <small>Lost</small>
              <span className="scale__lost num">{bps === null ? "–" : lost(bps)}</span>
            </span>
            {judged === "usual" ? (
              <State tone="good">As usual</State>
            ) : judged === "more" ? (
              <State tone="look">More than usual</State>
            ) : judged === "less" ? (
              <State tone="look">Less than usual</State>
            ) : (
              <Muted size={14}>
                {range
                  ? `Usually ${Math.round(range.lowBps / 100)} to ${Math.round(range.highBps / 100)}%`
                  : `Usually about ${Math.round(coffee.usualBps / 100)}%`}
              </Muted>
            )}
          </Row>
        </Panel>
        <Field
          label="Note"
          optional
          maxLength={500}
          placeholder="Anything odd?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Button type="submit" full busy={busy}>
          Save, next batch
        </Button>
        <Muted size={14}>
          {p.roast
            ? `Counted for the roast of ${w.day(p.roast.on, p.today)}, if the coffee is in it.`
            : "There is no roast today, so it is counted as an extra batch."}
        </Muted>
      </Stack>
    </form>
  );
}
