"use client";

import { type BeansPage, saveBeans } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Inline,
  Muted,
  Note,
  Row,
  SmallTitle,
  Stack,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { bpsOf, centsOf, inField, percentInField } from "./typed";

type Coffee = BeansPage["coffees"][number];
const ROAST = { light: "Light roast", medium: "Medium roast", dark: "Dark roast" } as const;

const madeOf = (c: Coffee): string =>
  c.parts.length > 1 ? c.parts.map((p) => `${p.percent}% ${p.word}`).join(", ") : "One coffee";

/** What a pound of green costs, what the roaster takes, and what a bag with its label costs (Web 18.2). */
export function BeansForm({
  shop,
  page: p,
  next,
  first,
}: {
  readonly shop: string;
  readonly page: BeansPage;
  /** Where "Next" leads. */
  readonly next: string;
  /** Still in the set-up: "Next" and "Later" instead of "Save". */
  readonly first: boolean;
}) {
  const router = useRouter();
  // A green coffee has one price, in whatever it goes. A coffee without one is its own green.
  const keyOf = (c: Coffee) => c.parts[0]?.lotId ?? c.id;
  const [prices, setPrices] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(
      p.coffees.flatMap((c) =>
        c.parts.length === 0
          ? [[c.id, ""]]
          : c.parts.map((x) => [x.lotId, x.centsPerLb === null ? "" : inField(x.centsPerLb)]),
      ),
    ),
  );
  const [losses, setLosses] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(p.coffees.map((c) => [c.id, percentInField(c.lossBps)])),
  );
  const [bags, setBags] = useState<Readonly<Record<number, string>>>(() =>
    Object.fromEntries(p.sizes.map((s) => [s.grams, inField(s.cents)])),
  );
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();

  const priceOf = (key: string) => centsOf(prices[key] ?? "");
  const priceWrong = (key: string) => {
    const text = (prices[key] ?? "").trim();
    const cents = priceOf(key);
    return text !== "" && (cents === null || cents < 1 || cents > 100_000) ? "Like $5.40" : null;
  };
  const lossWrong = (id: string) => {
    const bps = bpsOf(losses[id] ?? "");
    return bps === null || bps < 0 || bps > 4000 ? "From 0 to 40%" : null;
  };
  /** The beans in one small bag, with what stands in the fields now. */
  const beansOf = (c: Coffee): number | null => {
    const bps = bpsOf(losses[c.id] ?? "");
    if (c.greenLb === null || bps === null || bps > 4000) return null;
    const roasted = c.greenLb * (1 - c.lossBps / 10_000);
    const parts = c.parts.length > 0 ? c.parts : [{ lotId: c.id, percent: 100 }];
    let aPound = 0;
    for (const x of parts) {
      const cents = priceOf(x.lotId);
      if (cents === null) return null;
      aPound += (cents * x.percent) / 100;
    }
    return (aPound * roasted) / (1 - bps / 10_000);
  };
  const single = new Set(p.coffees.filter((c) => c.parts.length <= 1).map(keyOf));
  const anyWrong =
    Object.keys(prices).some(priceWrong) ||
    p.coffees.some((c) => lossWrong(c.id)) ||
    p.sizes.some((s) => (bags[s.grams] ?? "").trim() !== "" && centsOf(bags[s.grams] ?? "") === null);
  const noPrice = p.coffees.filter((c) => beansOf(c) === null).length;

  const save = () => {
    setTried(true);
    if (anyWrong) return;
    void run(async () => {
      const own = new Set(p.coffees.filter((c) => c.parts.length === 0).map((c) => c.id));
      await askApi(saveBeans, {
        params: { shop },
        body: {
          coffees: p.coffees.map((c) => {
            const loss = bpsOf(losses[c.id] ?? "");
            const cents = own.has(c.id) ? priceOf(c.id) : null;
            return {
              id: c.id,
              ...(loss !== null && loss !== c.lossBps ? { lossBps: loss } : {}),
              ...(cents === null ? {} : { centsPerLb: cents }),
            };
          }),
          lots: Object.keys(prices)
            .filter((key) => !own.has(key))
            .flatMap((id) => {
              const centsPerLb = priceOf(id);
              return centsPerLb === null ? [] : [{ id, centsPerLb }];
            }),
          packaging: p.sizes.flatMap((s) => {
            const cents = centsOf(bags[s.grams] ?? "");
            // A usual number that nobody touched stays a guess, and the page says so.
            return cents === null || (s.isUsual && cents === s.cents) ? [] : [{ grams: s.grams, cents }];
          }),
        },
      });
      router.push(next);
      router.refresh();
    });
  };
  const price = (key: string, name: string) => (
    <Field
      label="A pound of green"
      inputMode="decimal"
      placeholder="$5.40"
      aria-label={`A pound of green, ${name}`}
      value={prices[key] ?? ""}
      onChange={(e) => setPrices({ ...prices, [key]: e.target.value })}
      wrong={tried ? priceWrong(key) : null}
    />
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Stack gap={[28, 40]}>
        <div className="beans">
          <div className="beans__head" aria-hidden="true">
            <span>Coffee</span>
            <span>A pound of green</span>
            <span>Lost in the roaster</span>
            <span>Beans in a bag</span>
          </div>
          <ul>
            {p.coffees.map((c) => {
              const beans = beansOf(c);
              const blend = c.parts.length > 1;
              return (
                <li key={c.id}>
                  <span className="beans__name">
                    <strong>{c.name}</strong>
                    <small>
                      {madeOf(c)}.{" "}
                      <Inline to={paths.shop(shop, `review/start/beans/${c.id}`)}>
                        {blend ? "Change" : "It is a blend"}
                        <span className="sr-only">: {c.name}</span>
                      </Inline>
                    </small>
                  </span>
                  <span className="beans__price">
                    {blend ? (
                      <Stack gap={8}>
                        {c.parts
                          .filter((x) => !single.has(x.lotId))
                          .map((x) => (
                            <Stack key={x.lotId} gap={2}>
                              <Muted size={14}>{x.word}</Muted>
                              {price(x.lotId, x.name)}
                            </Stack>
                          ))}
                        {c.parts.every((x) => single.has(x.lotId)) ? (
                          <Muted size={14}>From the coffees in it</Muted>
                        ) : null}
                      </Stack>
                    ) : (
                      price(keyOf(c), c.name)
                    )}
                  </span>
                  <Field
                    label="Lost in the roaster"
                    aria-label={`Lost in the roaster, ${c.name}`}
                    inputMode="decimal"
                    value={losses[c.id] ?? ""}
                    onChange={(e) => setLosses({ ...losses, [c.id]: e.target.value })}
                    help={
                      c.lossFrom === "weighed"
                        ? "From your batches"
                        : c.weighedBps !== null
                          ? `Your batches say ${w.percent(Math.round(c.weighedBps / 10) * 10)}`
                          : c.lossFrom === "usual" && c.roast
                            ? `Usual for a ${ROAST[c.roast].toLowerCase()}`
                            : undefined
                    }
                    wrong={tried ? lossWrong(c.id) : null}
                  />
                  <span className="beans__sum" aria-live="polite">
                    {beans === null ? (
                      <Muted size={14}>Price missing</Muted>
                    ) : (
                      <>
                        <strong className="num">{w.usd(Math.round(beans))}</strong>
                        <small>in {c.size ?? "a bag"}</small>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <Note icon="bean" title="Not sure how much weight you lose?" live={false}>
          <span>
            Light roasts lose about 12%, medium 15%, dark 20%. We filled in the usual number for each roast,
            and you can type over it. Weigh one batch before and after, and it is yours.
          </span>
        </Note>
        {p.sizes.length > 0 ? (
          <Stack gap={14}>
            <Stack gap={2}>
              <SmallTitle>What does the bag itself cost?</SmallTitle>
              <Muted>With its valve and label. Your last order of bags, divided by how many came.</Muted>
            </Stack>
            <Grid cols={[2, 4]} gap={14}>
              {p.sizes.map((s) => (
                <Field
                  key={s.grams}
                  label={`A ${s.label} bag`}
                  inputMode="decimal"
                  value={bags[s.grams] ?? ""}
                  onChange={(e) => setBags({ ...bags, [s.grams]: e.target.value })}
                  help={s.isUsual ? "A usual price, not yours yet" : undefined}
                  wrong={tried && centsOf(bags[s.grams] ?? "") === null ? "Like $0.70" : null}
                />
              ))}
            </Grid>
          </Stack>
        ) : null}
        <Stack gap={12}>
          <Wrong>{wrong || (tried && anyWrong ? "Please look at the fields marked above." : "")}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy}>
              {first ? "Next" : "Save"}
            </Button>
            <ButtonLink look="second" to={paths.shop(shop, first ? "review/start" : "review")}>
              {first ? "Later" : "Cancel"}
            </ButtonLink>
          </Row>
          {noPrice > 0 && noPrice < p.coffees.length ? (
            <Muted size={14}>
              {w.count(noPrice, "coffee")} without a price {noPrice === 1 ? "is" : "are"} left out until you
              know it.
            </Muted>
          ) : null}
        </Stack>
      </Stack>
    </form>
  );
}
