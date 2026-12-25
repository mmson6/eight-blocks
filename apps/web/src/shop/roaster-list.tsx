"use client";

import type { AnswerOf, listRoasters } from "@hereabouts/contracts";
import { ButtonLink, cx, Muted, SearchBox, Stack, Text, ToolTitle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { paths } from "../paths";
import { PlaceMap } from "./map";
import { RoasterRows } from "./rows";
import { whereText } from "./when-text";

type Page = AnswerOf<typeof listRoasters>;
interface Filter {
  readonly q?: string | undefined;
  readonly open?: "1" | undefined;
  readonly pickup?: "1" | undefined;
}

export function RoasterList({
  page,
  filter,
  count,
  onMap,
}: {
  readonly page: Page;
  readonly filter: Filter;
  readonly count: number;
  /** On a phone: the map instead of the list. */
  readonly onMap: boolean;
}) {
  const router = useRouter();
  const { slug: market, today, name: city } = page.market;
  const [typed, setTyped] = useState(filter.q ?? "");
  const [chosen, setChosen] = useState<string | null>(
    () => page.pins.find((p) => p.open)?.slug ?? page.pins[0]?.slug ?? null,
  );
  const go = (change: Filter & { readonly show?: string; readonly view?: string | undefined }) =>
    paths.roasters(market, { ...filter, view: onMap ? "map" : undefined, ...change });

  // biome-ignore lint/correctness/useExhaustiveDependencies: only what is typed starts a search
  useEffect(() => {
    const words = typed.trim();
    if (words === (filter.q ?? "")) return;
    const wait = setTimeout(() => router.replace(go({ q: words || undefined }), { scroll: false }), 250);
    return () => clearTimeout(wait);
  }, [typed]);

  const chips: [string, boolean, Filter][] = [
    ["All", !filter.open && !filter.pickup, { open: undefined, pickup: undefined }],
    ["Order here", filter.open === "1", { open: "1", pickup: undefined }],
    ["Pickup", filter.pickup === "1", { open: undefined, pickup: "1" }],
  ];
  const left = page.total - page.roasters.length;
  const picked = page.roasters.find((r) => r.slug === chosen) ?? null;
  const pin = page.pins.find((p) => p.slug === chosen) ?? null;

  const map = (
    <PlaceMap
      label="Roasteries on the map"
      className="fill"
      chosen={chosen}
      onChoose={setChosen}
      pins={[
        ...page.pins.map((p) => ({
          id: p.slug,
          at: p.at,
          name: p.name,
          ...(p.open
            ? {
                label: `${w.shortShop(p.name)}${p.nextRoast ? `, ${w.weekdayName(p.nextRoast).slice(0, 3)}` : ""}`,
              }
            : {}),
        })),
        ...(page.place?.at ? [{ id: "me", at: page.place.at, name: page.place.name, me: true }] : []),
      ]}
    >
      {pin ? (
        <div className="map__card">
          {picked?.photo ? <img className="photo map__photo" src={picked.photo.url} alt="" /> : null}
          <div
            className="stack grow"
            style={{
              gap: 10,
              justifyContent: "space-between",
              padding: picked?.photo ? "18px 20px 18px 0" : 20,
            }}
          >
            <Stack gap={2}>
              <span className="title title--small">{pin.name}</span>
              {picked ? <Muted>{whereText(picked.area, picked.miles)}</Muted> : null}
              {picked && picked.ready > 0 ? (
                <Text strong tone="accent" size={15}>
                  {w.count(picked.ready, "coffee")} ready now
                </Text>
              ) : null}
              {pin.nextRoast ? <Muted>Next roast {w.day(pin.nextRoast, today)}</Muted> : null}
              {pin.open ? null : <Muted>Not on Hereabouts yet</Muted>}
            </Stack>
            <ButtonLink to={paths.roaster(market, pin.slug)} look="second" small>
              {picked && picked.coffees > 0 ? `See ${w.count(picked.coffees, "coffee")}` : "See page"}
            </ButtonLink>
          </div>
        </div>
      ) : null}
    </PlaceMap>
  );

  return (
    <div className={cx("with-map", onMap && "with-map--map")}>
      <div className="with-map__list">
        <Stack gap={[20, 26]}>
          <Stack gap={10}>
            <ToolTitle>Roasters in {city}</ToolTitle>
            <Text tone="muted" size={[16, 17]}>
              {w.count(page.inAll, "roaster")}, {page.open} take orders here.{" "}
              {page.place ? `Nearest to ${page.place.name} first.` : "The next roast first."}
            </Text>
          </Stack>
          <SearchBox label="Name or neighborhood" value={typed} onChange={setTyped} />
          <nav aria-label="Filter the list" className="chips">
            {chips.map(([label, on, next]) => (
              <Link
                key={label}
                href={go(next)}
                scroll={false}
                className={cx("btn btn--small", on ? "btn--chosen" : "btn--chip")}
                aria-current={on ? "true" : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          <nav aria-label="List or map" className="segments on-phone">
            <Link href={go({ view: undefined })} scroll={false} aria-current={onMap ? undefined : "page"}>
              List
            </Link>
            <Link href={go({ view: "map" })} scroll={false} aria-current={onMap ? "page" : undefined}>
              Map
            </Link>
          </nav>
          <div className="with-map__rows" aria-live="polite">
            {page.roasters.length > 0 ? (
              <RoasterRows roasters={page.roasters} market={market} today={today} />
            ) : (
              <Text as="p">No roaster has this name. Try a neighborhood, or part of the name.</Text>
            )}
            {left > 0 ? (
              <div className="row row--between" style={{ paddingTop: 20 }}>
                <Muted>
                  Showing {page.roasters.length} of {page.total}
                </Muted>
                <ButtonLink to={go({ show: String(count + 20) })} look="second" small scroll={false}>
                  Show more
                </ButtonLink>
              </div>
            ) : null}
          </div>
        </Stack>
      </div>
      <div className="with-map__map">{map}</div>
    </div>
  );
}
