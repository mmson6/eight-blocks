import "server-only";
import { type CityPromises, type Me, type ShopStatus, shopStatus, whoAmI } from "@hereabouts/contracts";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { BAG_COOKIE, bagsIn, readBag } from "../bag/cookie";
import { CITY_HEADER, PLACE_COOKIE, type PlaceChoice, readCity, readPlace } from "../place/cookie";
import { ask } from "./api";

export interface Visitor {
  readonly me: Me | null;
  readonly place: PlaceChoice | null;
  readonly bags: number;
  readonly market: {
    readonly slug: string;
    readonly name: string;
    readonly city: string;
    readonly promises: CityPromises;
  };
  /** False before the first city opens. Then `market` is the one that comes, for the policies and for signing in. */
  readonly isOpen: boolean;
  /** There is a second city to choose (Web 12.11). */
  readonly moreCities: boolean;
  /** From when our terms count, and what comes next. */
  readonly terms: ShopStatus["terms"];
  readonly banner: string | null;
  /** One of us has stopped new orders for a moment (Web 10.22). */
  readonly closed: boolean;
  /** Who we are: the address, the phone and the email that stand on the policies. */
  readonly company: { readonly address: string; readonly phone: string; readonly email: string };
  readonly signInWith: readonly ("apple" | "google")[];
}

/** For a page that shows what a city sells, or its fees. Before the first one opens there is only the first page. */
export async function openCity(): Promise<Visitor> {
  const who = await visitor();
  if (!who.isOpen) redirect("/");
  return who;
}

/** Which cities there are, and what is switched off. Also asked once for each request. */
export const siteStatus = cache((): Promise<ShopStatus> => ask(shopStatus, {}));

/** Who looks at this page. Asked once for each request, however many parts of the page want to know. */
export const visitor = cache(async (): Promise<Visitor> => {
  const [jar, here, { me }, status] = await Promise.all([
    cookies(),
    headers(),
    ask(whoAmI, {}),
    siteStatus(),
  ]);
  const said = jar.get(PLACE_COOKIE)?.value;
  const place = readPlace(said);
  // The city whose page is open, the one they chose, or our first one.
  const known = (slug: string | null) => status.markets.find((m) => m.slug === slug);
  const market = known(here.get(CITY_HEADER)) ?? known(readCity(said)) ?? status.markets[0] ?? status.first;
  if (!market) throw new Error("There is no city");
  return {
    me,
    place: place && place.market === market.slug ? place : null,
    bags: bagsIn(readBag(jar.get(BAG_COOKIE)?.value)),
    market,
    isOpen: status.markets.length > 0,
    moreCities: status.moreCities,
    terms: status.terms,
    banner: status.banner,
    closed: status.checkoutClosed,
    company: status.company,
    signInWith: status.signInWith,
  };
});
