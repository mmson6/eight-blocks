import "server-only";
import { type CityPromises, type Me, type ShopStatus, shopStatus, whoAmI } from "@hereabouts/contracts";
import { cookies } from "next/headers";
import { cache } from "react";
import { BAG_COOKIE, bagsIn, readBag } from "../bag/cookie";
import { PLACE_COOKIE, type PlaceChoice, readPlace } from "../place/cookie";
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
  /** From when our terms count, and what comes next. */
  readonly terms: ShopStatus["terms"];
  readonly banner: string | null;
  /** One of us has stopped new orders for a moment (Web 10.22). */
  readonly closed: boolean;
  /** Who we are: the address, the phone and the email that stand on the policies. */
  readonly company: { readonly address: string; readonly phone: string; readonly email: string };
  readonly signInWith: readonly ("apple" | "google")[];
}

/** Who looks at this page. Asked once for each request, however many parts of the page want to know. */
export const visitor = cache(async (): Promise<Visitor> => {
  const [jar, { me }, status] = await Promise.all([cookies(), ask(whoAmI, {}), ask(shopStatus, {})]);
  const place = readPlace(jar.get(PLACE_COOKIE)?.value);
  const market = status.markets.find((m) => m.slug === place?.market) ?? status.markets[0];
  if (!market) throw new Error("No city is open");
  return {
    me,
    place: place && place.market === market.slug ? place : null,
    bags: bagsIn(readBag(jar.get(BAG_COOKIE)?.value)),
    market,
    terms: status.terms,
    banner: status.banner,
    closed: status.checkoutClosed,
    company: status.company,
    signInWith: status.signInWith,
  };
});
