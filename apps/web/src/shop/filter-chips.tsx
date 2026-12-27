"use client";

import { listCoffees } from "@eightblocks/contracts";
import { Button, ButtonLink, Check, Chips, cx, Icon, Sheet, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { withQuery } from "../paths";
import type { PlaceChoice } from "../place/cookie";
import { PlaceSheet } from "../place/place-sheet";
import type { Filter } from "./filters";

interface Props {
  readonly filter: Filter;
  readonly market: { readonly slug: string; readonly name: string };
  readonly place: PlaceChoice | null;
  readonly base: string;
}

const without = (filter: Filter, key: keyof Filter): Filter =>
  Object.fromEntries(Object.entries(filter).filter(([k]) => k !== key)) as Filter;

/** The most asked questions are one tap. Everything else stands in "Filters" (Web 1.7). */
export function FilterChipsClient({ filter, market, place, base }: Props) {
  const [open, setOpen] = useState(false);
  const [asksPlace, setAsksPlace] = useState(false);
  const chips: [label: string, on: boolean, next: Filter][] = [
    ["Ready now", filter.when === "ready", { when: "ready" }],
    ["This week", filter.when === "week", { when: "week" }],
    ["Fruity", filter.taste === "fruity_bright", { taste: "fruity_bright" }],
    ["Chocolate", filter.taste === "chocolate_nutty", { taste: "chocolate_nutty" }],
    ["Bold", filter.taste === "bold_dark", { taste: "bold_dark" }],
    ["Within 5 miles", filter.miles === "5", { miles: "5" }],
  ];
  const hrefOf = (f: Filter) => withQuery(base, f as Record<string, string>);
  return (
    <nav aria-label="Filter the list" className="chips">
      {chips.map(([label, on, next]) => {
        const key = Object.keys(next)[0] as keyof Filter;
        const href = hrefOf(on ? without(filter, key) : { ...filter, ...next });
        const look = cx("btn btn--small", on ? "btn--chosen" : "btn--chip");
        if (key === "miles" && !place) {
          return (
            <button key={label} type="button" className={look} onClick={() => setAsksPlace(true)}>
              {label}
            </button>
          );
        }
        return (
          <Link key={label} href={href} className={look} aria-current={on ? "true" : undefined}>
            {label}
            {on ? (
              <>
                <Icon name="x" size={16} stroke={2} />
                <span className="sr-only">, take it off</span>
              </>
            ) : null}
          </Link>
        );
      })}
      <Button look="chip" small onClick={() => setOpen(true)}>
        <Icon name="filter" size={18} />
        Filters
      </Button>
      {open ? (
        <FilterSheet
          filter={filter}
          market={market}
          place={place}
          base={base}
          onClose={() => setOpen(false)}
        />
      ) : null}
      {asksPlace ? <PlaceSheet market={market} place={place} onClose={() => setAsksPlace(false)} /> : null}
    </nav>
  );
}

function FilterSheet({ filter, market, place, base, onClose }: Props & { readonly onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<Filter>(filter);
  const [found, setFound] = useState<number | null>(null);
  const set = (key: keyof Filter, value: string | undefined) =>
    setF((now) => (value === undefined ? without(now, key) : { ...now, [key]: value }));

  useEffect(() => {
    let mine = true;
    const { miles, ...rest } = f;
    askApi(listCoffees, {
      query: {
        market: market.slug,
        near: place?.slug,
        ...rest,
        miles: place && miles ? Number(miles) : undefined,
        count: 1,
      },
    }).then(
      (a) => mine && setFound(a.total),
      () => mine && setFound(null),
    );
    return () => {
      mine = false;
    };
  }, [f, market.slug, place]);

  return (
    <Sheet title="Filters" onClose={onClose}>
      <Stack gap={10}>
        <Text strong>When</Text>
        <Chips
          wrap
          label="When"
          options={[
            { value: "", label: "Any day" },
            { value: "ready", label: "Ready now" },
            { value: "week", label: "This week" },
          ]}
          chosen={[f.when ?? ""]}
          onPress={(v) => set("when", v || undefined)}
        />
      </Stack>
      <Stack gap={10}>
        <Text strong>Taste</Text>
        <Chips
          wrap
          label="Taste"
          options={Object.entries(w.TASTES).map(([value, label]) => ({ value, label }))}
          chosen={f.taste ? [f.taste] : []}
          onPress={(v) => set("taste", v === f.taste ? undefined : v)}
        />
      </Stack>
      {place ? (
        <Stack gap={10}>
          <Text strong>Distance from {place.name}</Text>
          <Chips
            wrap
            label="Distance"
            options={[
              { value: "2", label: "2 miles" },
              { value: "5", label: "5 miles" },
              { value: "10", label: "10 miles" },
              { value: "", label: "Any" },
            ]}
            chosen={[f.miles ?? ""]}
            onPress={(v) => set("miles", v || undefined)}
          />
        </Stack>
      ) : null}
      <Stack>
        <Check checked={f.decaf === "1"} onChange={(e) => set("decaf", e.target.checked ? "1" : undefined)}>
          Decaf only
        </Check>
        <Check checked={f.pickup === "1"} onChange={(e) => set("pickup", e.target.checked ? "1" : undefined)}>
          I can pick it up
        </Check>
      </Stack>
      <div className="row" style={{ gap: 12 }}>
        <ButtonLink to={base} look="second">
          Clear
        </ButtonLink>
        <Button
          className="grow"
          onClick={() => {
            router.push(withQuery(base, f as Record<string, string>));
            onClose();
          }}
        >
          {found === null ? "Show coffees" : `Show ${w.count(found, "coffee")}`}
        </Button>
      </div>
    </Sheet>
  );
}
