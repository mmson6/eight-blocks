"use client";

import { type AnswerOf, listAreas } from "@hereabouts/contracts";
import { Button, Icon, Muted, SearchBox, Sheet, Text } from "@hereabouts/ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { PLACE_COOKIE, type PlaceChoice, writePlace, YEAR } from "./cookie";

type Found = AnswerOf<typeof listAreas>;

const EARTH = 3958.8;
const rad = (d: number) => (d * Math.PI) / 180;
/** Worked out here, on the device, so the position never leaves it. */
function milesTo(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function PlaceSheet({
  market,
  place,
  locate = false,
  onClose,
}: {
  readonly market: { readonly slug: string; readonly name: string };
  readonly place: PlaceChoice | null;
  readonly locate?: boolean;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [state, setState] = useState<"idle" | "asking" | "refused" | "failed">("idle");
  const [problem, setProblem] = useState("");
  const latest = useRef(0);

  useEffect(() => {
    const round = ++latest.current;
    const wait = setTimeout(
      () => {
        askApi(listAreas, { query: { market: market.slug, ...(typed ? { q: typed } : {}) } }).then(
          (answer) => round === latest.current && setFound(answer),
          (error) => round === latest.current && setProblem(wentWrong(error)),
        );
      },
      typed ? 150 : 0,
    );
    return () => clearTimeout(wait);
  }, [typed, market.slug]);

  const choose = useCallback(
    (area: { readonly slug: string; readonly name: string }) => {
      // biome-ignore lint/suspicious/noDocumentCookie: the server reads it to put the closest first
      document.cookie = `${PLACE_COOKIE}=${writePlace({ market: market.slug, ...area })}; path=/; max-age=${YEAR}; samesite=lax`;
      onClose();
      router.refresh();
    },
    [market.slug, onClose, router],
  );

  const askTheDevice = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setState("failed");
      return;
    }
    setState("asking");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const me = { lat: coords.latitude, lng: coords.longitude };
        try {
          const all = await askApi(listAreas, { query: { market: market.slug } });
          if (milesTo(me, all.market.center) > all.market.nearbyMiles) {
            onClose();
            router.push(`/${market.slug}/too-far?miles=${Math.round(milesTo(me, all.market.center))}`);
            return;
          }
          const closest = all.areas
            .flatMap((a) => (a.at ? [{ a, miles: milesTo(me, a.at) }] : []))
            .sort((x, y) => x.miles - y.miles)[0];
          if (closest) choose(closest.a);
          else setState("failed");
        } catch {
          setState("failed");
        }
      },
      (error) => setState(error.code === error.PERMISSION_DENIED ? "refused" : "failed"),
      { maximumAge: 600_000, timeout: 10_000 },
    );
  }, [choose, market.slug, onClose, router]);

  const asked = useRef(false);
  useEffect(() => {
    if (locate && !asked.current) {
      asked.current = true;
      askTheDevice();
    }
  }, [locate, askTheDevice]);

  const areas = found?.areas.slice(0, typed ? 8 : 6) ?? [];
  return (
    <Sheet title="Where are you?" onClose={onClose}>
      <SearchBox
        label="Neighborhood or ZIP code"
        value={typed}
        onChange={setTyped}
        autoComplete="postal-code"
        autoFocus
      />
      <div aria-live="polite">
        {areas.length > 0 ? (
          <ul>
            {areas.map((a) => (
              <li key={a.slug}>
                <button type="button" className="place-line btn-bare" onClick={() => choose(a)}>
                  <span className="stack">
                    <Text strong size={17}>
                      {a.name}
                    </Text>
                    <Muted>{[a.zips[0], a.town].filter(Boolean).join(", ")}</Muted>
                  </span>
                  {place?.slug === a.slug ? (
                    <span className="t--accent">
                      <Icon name="check" size={22} />
                      <span className="sr-only">chosen</span>
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {found?.far ? (
          <Text as="p">
            {found.far.name} is {Math.round(found.far.miles)} miles from {market.name}. No roaster near you
            takes orders here yet.{" "}
            <a
              className="inline"
              href={`/${market.slug}/too-far?miles=${Math.round(found.far.miles)}&from=${encodeURIComponent(found.far.name)}`}
            >
              Tell me when you open here
            </a>
          </Text>
        ) : found && typed && areas.length === 0 ? (
          <Text as="p" tone="muted">
            We do not know “{typed}”. Try a ZIP code or another name.
          </Text>
        ) : null}
        {problem ? (
          <Text as="p" tone="error">
            {problem}
          </Text>
        ) : null}
      </div>
      <Button look="second" full busy={state === "asking"} onClick={askTheDevice}>
        <Icon name="pin" />
        Use my location
      </Button>
      <div role="status">
        {state === "refused" ? (
          <Text as="p" size={15}>
            Your browser did not share it. That is fine: type your neighborhood or ZIP code above.
          </Text>
        ) : state === "failed" ? (
          <Text as="p" size={15}>
            Your device did not find it. Type your neighborhood or ZIP code above.
          </Text>
        ) : (
          <Muted>We use it to show the closest roasters. It stays on your phone or computer.</Muted>
        )}
      </div>
    </Sheet>
  );
}
