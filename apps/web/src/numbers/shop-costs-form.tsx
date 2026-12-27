"use client";

import { type ShopCostsPage, saveShopCosts } from "@eightblocks/contracts";
import { cents, shopCostsFor } from "@eightblocks/core/live";
import { Button, ButtonLink, Field, Grid, Inline, Muted, Panel, Row, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsOf, inField } from "./typed";

type Line = ShopCostsPage["rows"][number];
const NAME: Readonly<Record<Line["category"], string>> = {
  rent: "Rent",
  wages: "Wages",
  power_gas: "Power and gas",
  insurance: "Insurance",
  software: "Website and software",
  phone_internet: "Phone and internet",
  accountant: "Accountant",
  other: "Everything else",
};
const TIME = { week: "a week", month: "a month", quarter: "every three months", year: "a year" } as const;
const MUST: readonly Line["category"][] = ["rent", "wages", "power_gas"];

/** Rent, wages, power. Rough is fine (Web 18.3). */
export function ShopCostsForm({
  shop,
  page: p,
  first,
  next,
}: {
  readonly shop: string;
  readonly page: ShopCostsPage;
  readonly first: boolean;
  readonly next: string;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(p.rows.map((r) => [r.category, inField(r.cents)])),
  );
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const wrongOf = (r: Line) =>
    (typed[r.category] ?? "").trim() !== "" && centsOf(typed[r.category] ?? "") === null
      ? "Type an amount, like $285."
      : null;
  const rows = p.rows.map((r) => ({
    ...r,
    now: r.several ? r.cents : centsOf(typed[r.category] ?? ""),
  }));
  const known = rows.flatMap((r) =>
    r.now === null ? [] : [{ name: r.category, amountCents: cents(r.now), every: r.every }],
  );
  const aWeek = shopCostsFor(known, 7) + p.othersAWeek;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (p.rows.some(wrongOf)) return;
        void run(async () => {
          await askApi(saveShopCosts, {
            params: { shop },
            body: {
              rows: rows
                .filter((r) => !r.several)
                .map((r) => ({ category: r.category, cents: r.now === 0 ? null : r.now, every: r.every })),
            },
          });
          router.push(next);
          router.refresh();
        });
      }}
    >
      <Stack gap={[24, 32]}>
        <Split
          width={340}
          gap={[24, 48]}
          side={
            <Panel>
              <Stack gap={8} aria-live="polite">
                <Muted size={14}>That is, every week</Muted>
                <span className="kept__sum num">{w.whole(aWeek)}</span>
                <Muted>
                  Before the first bag is sold. Your own pay is not in here, it comes out of what you keep.
                </Muted>
              </Stack>
            </Panel>
          }
        >
          <Grid cols={[1, 2]} gap={16}>
            {p.rows.map((r) =>
              r.several ? (
                <Stack key={r.category} gap={4}>
                  <strong>
                    {NAME[r.category]}, {TIME[r.every]}
                  </strong>
                  <Muted>
                    {r.cents === null ? "" : `${w.usd(r.cents)}. `}You have several.{" "}
                    <Inline to={paths.shop(shop, "costs/regular")}>Change them in the list</Inline>
                  </Muted>
                </Stack>
              ) : (
                <Field
                  key={r.category}
                  label={`${NAME[r.category]}, ${TIME[r.every]}`}
                  optional={!MUST.includes(r.category)}
                  inputMode="decimal"
                  value={typed[r.category] ?? ""}
                  onChange={(e) => setTyped({ ...typed, [r.category]: e.target.value })}
                  help={
                    r.category === "wages"
                      ? "Everyone except yourselves, with the payroll tax on top"
                      : r.category === "other" && p.othersAWeek > 0
                        ? `Next to it, ${w.whole(p.othersAWeek)} a week stand in your list of regular costs`
                        : undefined
                  }
                  wrong={tried ? wrongOf(r) : null}
                />
              ),
            )}
          </Grid>
        </Split>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            {first ? "Next" : "Save"}
          </Button>
          <ButtonLink look="second" to={paths.shop(shop, first ? "review/start/beans" : "costs/regular")}>
            {first ? "Back" : "Cancel"}
          </ButtonLink>
        </Row>
      </Stack>
    </form>
  );
}
