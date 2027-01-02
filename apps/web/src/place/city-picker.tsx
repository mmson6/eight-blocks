"use client";

import { type Cities, listCities } from "@eightblocks/contracts";
import { Button, Choices, Icon, Muted, SearchBox, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";
import { TellMe } from "../shop/tell-me";
import { PLACE_COOKIE, writePlace, YEAR } from "./cookie";
import { milesTo } from "./miles";

type City = Cities["cities"][number];
type Found = NonNullable<Cities["found"]>;

const saysOf = (c: City): string =>
  c.isOpen
    ? `${w.count(c.roasters, "roaster")}${c.takeOrders > 0 ? `, ${c.takeOrders} ${c.takeOrders === 1 ? "takes" : "take"} orders` : ""}`
    : "Opening soon";

/** "Where are you?" for a second city (Web 12.11). The position of a device never leaves it. */
export function CityPicker({
  cities,
  now,
  email,
}: {
  readonly cities: readonly City[];
  /** The city they see at the moment. */
  readonly now: string;
  /** The address of who is signed in. */
  readonly email: string | null;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [unknown, setUnknown] = useState("");
  const [picked, setPicked] = useState(now);
  const [device, setDevice] = useState<"idle" | "asking" | "refused" | "failed" | "far">("idle");
  const [problem, setProblem] = useState("");
  const latest = useRef(0);

  useEffect(() => {
    const round = ++latest.current;
    const words = typed.trim();
    if (words.length < 2) {
      setFound(null);
      setUnknown("");
      return;
    }
    const wait = setTimeout(() => {
      askApi(listCities, { query: { q: words } }).then(
        (answer) => {
          if (round !== latest.current) return;
          setProblem("");
          setFound(answer.found);
          setUnknown(answer.found ? "" : words);
          if (answer.found?.city) setPicked(answer.found.city);
        },
        (error) => round === latest.current && setProblem(wentWrong(error)),
      );
    }, 250);
    return () => clearTimeout(wait);
  }, [typed]);

  const askTheDevice = () => {
    if (!("geolocation" in navigator)) return setDevice("failed");
    setDevice("asking");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const me = { lat: coords.latitude, lng: coords.longitude };
        const [closest] = cities
          .map((c) => ({ c, miles: milesTo(me, c.center) }))
          .sort((a, b) => a.miles - b.miles);
        if (closest && closest.miles <= closest.c.nearbyMiles) {
          setPicked(closest.c.slug);
          setDevice("idle");
        } else setDevice("far");
      },
      (error) => setDevice(error.code === error.PERMISSION_DENIED ? "refused" : "failed"),
      { maximumAge: 600_000, timeout: 10_000 },
    );
  };

  const city = cities.find((c) => c.slug === picked);
  const farAway = found !== null && found.city === null;
  const go = () => {
    if (!city) return;
    const area = found?.city === city.slug ? found.area : null;
    // biome-ignore lint/suspicious/noDocumentCookie: the server reads it to show this city
    document.cookie = `${PLACE_COOKIE}=${writePlace({ market: city.slug, slug: area?.slug ?? "", name: area?.name ?? "" })}; path=/; max-age=${YEAR}; samesite=lax`;
    router.push(paths.home);
    router.refresh();
  };
  return (
    <Stack gap={[20, 24]}>
      <ToolTitle>Where are you?</ToolTitle>
      <SearchBox label="City or ZIP code" value={typed} onChange={setTyped} autoComplete="postal-code" />
      <Button look="second" full busy={device === "asking"} onClick={askTheDevice}>
        <Icon name="pin" size={18} />
        Use my location
      </Button>
      <div aria-live="polite">
        {unknown ? (
          <Text as="p" tone="muted">
            We do not know “{unknown}”. Try a ZIP code or another name.
          </Text>
        ) : found?.city ? (
          <Text as="p">{found.name}</Text>
        ) : device === "refused" ? (
          <Text as="p">Your browser did not share it. That is fine: type your city or ZIP code above.</Text>
        ) : device === "failed" ? (
          <Text as="p">Your device did not find it. Type your city or ZIP code above.</Text>
        ) : device === "far" ? (
          <Text as="p">
            No city of ours is near you yet. Type your ZIP code, and we tell you when one is.
          </Text>
        ) : (
          <Muted>It stays on your phone or computer.</Muted>
        )}
        {problem ? (
          <Text as="p" tone="error">
            {problem}
          </Text>
        ) : null}
      </div>
      {farAway ? (
        <Stack gap={14}>
          <Text as="p">
            {found.name} is {found.miles.toLocaleString("en-US")} miles from the closest city of ours. No
            roaster near you takes orders here yet.
          </Text>
          <TellMe
            wish={{ about: "area_opens", words: found.name, market: now }}
            button="Tell me when you open here"
            email={email}
            to={paths.told(now)}
          />
        </Stack>
      ) : null}
      <Choices
        name="city"
        legend="City"
        hideLegend
        value={picked}
        onChange={setPicked}
        options={cities.map((c) => ({ value: c.slug, title: c.name, detail: saysOf(c) }))}
      />
      {city && !city.isOpen ? (
        <TellMe
          key={city.slug}
          wish={{ about: "area_opens", words: city.middle, market: now }}
          button={`Tell me when ${city.name} opens`}
          email={email}
          to={paths.told(now)}
        />
      ) : (
        <Button full onClick={go}>
          Show me coffee
        </Button>
      )}
    </Stack>
  );
}
