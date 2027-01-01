import { ApiError, getArea, getCoffee, getRoaster, home } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { ask } from "../../../src/server/api";
import { roastDays } from "../../../src/shop/found";
import { type SharedPicture, sharedPicture } from "../../../src/shop/shared-picture";

/** Only for pages that exist, so nobody can make a picture of ours that says something else. */
async function whatFor([kind, market, first, second]: readonly string[]): Promise<SharedPicture | null> {
  if (kind === "coffee" && first && second) {
    const c = await ask(getCoffee, { params: { shop: first, coffee: second }, query: {} });
    if (c.state.is === "gone") return null;
    return {
      photo: c.photos[0]?.url ?? null,
      title: c.name,
      sub: `${c.shop.name}${c.shop.neighborhood ? `, ${c.shop.neighborhood}` : ""}`,
      line: c.ready
        ? "Ready to pick up now"
        : c.roast
          ? `Next roast ${w.day(c.roast.on, c.market.today)}`
          : "Sold out for now",
    };
  }
  if (kind === "roaster" && first) {
    const r = await ask(getRoaster, { params: { shop: first }, query: {} });
    const where = r.area?.name ?? r.town;
    return {
      photo: r.photos[0]?.url ?? null,
      title: r.name,
      sub: where ? `Coffee roaster in ${where}` : "Coffee roaster",
      line: roastDays(r),
    };
  }
  if (kind === "area" && market && first) {
    const { area, roasters } = await ask(getArea, { params: { area: first }, query: { market } });
    return {
      photo: "/pictures/trio.jpg",
      title: `Coffee roasters in ${area.name}`,
      sub: w.count(roasters.length, "roaster"),
      line: null,
    };
  }
  if (kind === "city" && market) {
    const page = await ask(home, { query: { market } });
    return {
      photo: "/pictures/trio.jpg",
      title: `Fresh coffee from ${page.market.city} roasters`,
      sub: "Every bag shows the day it was roasted, or the day it will be.",
      line: null,
    };
  }
  return null;
}

/** The picture of a shared link (App 9.17). `?r=` changes with the next roast, so an old picture is never sent again. */
export async function GET(
  _request: Request,
  { params }: { readonly params: Promise<{ readonly what: string[] }> },
): Promise<Response> {
  try {
    const picture = await whatFor((await params).what);
    if (picture) return await sharedPicture(picture);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
  return new Response("Nothing is here.", { status: 404 });
}
