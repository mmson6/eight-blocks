"use client";

import { type ApiError, type CoffeeLine, setReadyBags } from "@eightblocks/contracts";
import { Button, Field, Grid, Muted, Note, Row, Select, Sheet, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { plusDays } from "../work/line-words";

/** "Bags ready now": roasted extra, sold today (Web 8.3). */
export function ReadyBags({
  shop,
  today,
  coffees,
  days,
}: {
  readonly shop: string;
  readonly today: string;
  readonly coffees: readonly CoffeeLine[];
  /** So long after its roast a bag is sold. */
  readonly days: number;
}) {
  const router = useRouter();
  const some = coffees.filter((c) => c.kind === "coffee" && c.status !== "archived" && c.sizes.length > 0);
  const [id, setId] = useState(some[0]?.id ?? "");
  const coffee = some.find((c) => c.id === id);
  const [size, setSize] = useState("");
  const chosen = coffee?.sizes.find((s) => s.id === size) ?? coffee?.sizes[0];
  const [bags, setBags] = useState("");
  const [on, setOn] = useState(today);
  const { busy, wrong, setWrong, run } = useCall();
  const close = () => router.replace(paths.shop(shop, "coffees"), { scroll: false });
  const n = Number(bags);
  const has = chosen?.ready;
  const save = () => {
    if (!chosen) return;
    if (bags.trim() === "" || !Number.isInteger(n) || n < 0) return setWrong("How many bags are there?");
    void run(
      async () => {
        await askApi(setReadyBags, { params: { shop }, body: { size: chosen.id, bags: n, roastedOn: on } });
        close();
        router.refresh();
      },
      (error: ApiError) =>
        error.details.why === "not_yet"
          ? "The roast is in the future. Choose the day on which they were roasted."
          : error.details.why === "stopped"
            ? "You stopped this roast. Nobody can buy a bag of it, unless you say that the coffee is fine again."
            : error.details.why === "too_old"
              ? `These are older than ${w.daysLong(days)}, so they cannot go on sale here.`
              : null,
    );
  };
  return (
    <Sheet title="Bags ready now" onClose={close}>
      <Stack gap={18}>
        <Muted as="p">
          Roasted extra? Sell it today. It leaves your page by itself {w.daysLong(days)} after the roast.
        </Muted>
        {some.length === 0 ? (
          <Muted as="p">Add a coffee with a size and a price first.</Muted>
        ) : (
          <>
            <Grid cols={[1, 2]} gap={14}>
              <Select
                label="Coffee"
                value={id}
                onChange={(e) => {
                  setId(e.target.value);
                  setSize("");
                }}
                options={some.map((c) => ({ value: c.id, label: c.name }))}
              />
              <Select
                label="Size"
                value={chosen?.id ?? ""}
                onChange={(e) => setSize(e.target.value)}
                options={(coffee?.sizes ?? []).map((s) => ({ value: s.id, label: s.label }))}
              />
              <Field
                label="How many bags"
                inputMode="numeric"
                value={bags}
                onChange={(e) => setBags(e.target.value)}
                help={has ? `Now ${has.bags}, roasted ${w.day(has.roastedOn, today)}` : undefined}
              />
              <Field
                label="Roasted on"
                type="date"
                min={plusDays(today, -7)}
                max={today}
                value={on}
                onChange={(e) => setOn(e.target.value)}
              />
            </Grid>
            {n > 0 && on ? (
              <Note title={`Customers will see “Ready, roasted ${w.day(on, today)}”`} live={false}>
                Off your page after {w.day(plusDays(on, 7), today)}.
              </Note>
            ) : null}
          </>
        )}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button busy={busy} disabled={some.length === 0} onClick={save}>
            {bags.trim() === "0"
              ? "Nothing is left"
              : n > 0
                ? `Put ${w.count(n, "bag")} on sale`
                : "Put them on sale"}
          </Button>
          <Button look="second" onClick={close}>
            Cancel
          </Button>
        </Row>
      </Stack>
    </Sheet>
  );
}
