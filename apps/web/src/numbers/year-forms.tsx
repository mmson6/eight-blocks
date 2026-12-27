"use client";

import { countBags, saveYear } from "@eightblocks/contracts";
import { Button, Field, Grid, Muted, P, Row, Sheet, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { wholeOf } from "./typed";

/** What only the owner knows (Web 17.8). */
export function MilesForm({
  shop,
  year,
  miles,
  homeOffice,
}: {
  readonly shop: string;
  readonly year: number;
  readonly miles: number | null;
  readonly homeOffice: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [m, setMiles] = useState(miles === null ? "" : String(miles));
  const [h, setHome] = useState(homeOffice === null ? "" : String(homeOffice));
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const bad = (text: string, most: number) =>
    text.trim() !== "" && (wholeOf(text) === null || (wholeOf(text) ?? 0) > most)
      ? "Type a whole number."
      : null;
  const milesWrong = bad(m, 200_000);
  const homeWrong = bad(h, 5000);
  const say = miles === null && homeOffice === null ? "Type them" : "Change them";
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)} aria-label={`${say}: miles and home office`}>
        {say}
      </Button>
      {open ? (
        <Sheet title={`Miles and home office, ${year}`} onClose={() => setOpen(false)} width={480}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTried(true);
              if (milesWrong || homeWrong) return;
              void run(async () => {
                await askApi(saveYear, {
                  params: { shop, year },
                  body: { miles: wholeOf(m), homeOffice: wholeOf(h) },
                });
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <Stack gap={18}>
              <P>Both can lower your tax. Your accountant knows whether they count for you.</P>
              <Grid cols={2} gap={14}>
                <Field
                  label="Miles driven for the shop"
                  optional
                  inputMode="numeric"
                  value={m}
                  onChange={(e) => setMiles(e.target.value)}
                  wrong={tried ? milesWrong : null}
                />
                <Field
                  label="Office at home"
                  optional
                  inputMode="numeric"
                  beside="sq ft"
                  value={h}
                  onChange={(e) => setHome(e.target.value)}
                  wrong={tried ? homeWrong : null}
                />
              </Grid>
              <Wrong>{wrong}</Wrong>
              <Row>
                <Button type="submit" busy={busy}>
                  Save
                </Button>
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}

export interface ShelfSize {
  readonly id: string;
  readonly name: string;
}
/** Roasted bags on the last day of a year. The green is known from the books. */
export function ShelfForm({
  shop,
  year,
  sizes,
}: {
  readonly shop: string;
  readonly year: number;
  readonly sizes: readonly ShelfSize[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const { busy, wrong, setWrong, run } = useCall();
  const counts = sizes.flatMap((s) => {
    const bags = wholeOf(typed[s.id] ?? "");
    return bags === null ? [] : [{ sizeId: s.id, bags }];
  });
  const odd = sizes.some((s) => (typed[s.id] ?? "").trim() !== "" && wholeOf(typed[s.id] ?? "") === null);
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        Count the bags
      </Button>
      {open ? (
        <Sheet title={`Bags on Dec 31, ${year}`} onClose={() => setOpen(false)} width={520}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (odd || counts.length === 0) {
                setWrong(odd ? "Type whole numbers." : "Type at least one number.");
                return;
              }
              void run(async () => {
                await askApi(countBags, { params: { shop, year }, body: { counts } });
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <Stack gap={18}>
              <P>
                Roasted bags that stood on the shelf when the year ended. Leave empty what there was none of.
              </P>
              <Stack gap={12}>
                {sizes.map((s) => (
                  <Field
                    key={s.id}
                    label={s.name}
                    inputMode="numeric"
                    beside="bags"
                    value={typed[s.id] ?? ""}
                    onChange={(e) => setTyped({ ...typed, [s.id]: e.target.value })}
                  />
                ))}
              </Stack>
              <Muted size={14}>They count at what the beans and the bag cost you, not at their price.</Muted>
              <Wrong>{wrong}</Wrong>
              <Row>
                <Button type="submit" busy={busy}>
                  Save the count
                </Button>
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
