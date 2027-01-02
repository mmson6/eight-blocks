import type { SignedIn } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  done,
  findShopLink,
  followByEmail,
  getArea,
  getCoffee,
  getRoaster,
  home,
  howItWorks,
  joinWaitlist,
  listAreas,
  listCities,
  listCoffees,
  listingSeen,
  listRoasters,
  openShopLink,
  publicAddresses,
  reportConcern,
  reportListing,
  search,
  shopStatus,
  startEmailsAgain,
  stopEmails,
  tasteMatches,
} from "@eightblocks/contracts";
import { NotFound, Refused, type StopState, type Visitor, type WaitFor } from "@eightblocks/core";
import type { FastifyRequest } from "fastify";
import { addressOf } from "../address";
import type { Open } from "../open";
import { sent } from "../views";
import { cameFrom, FROM_COOKIE, personOf, setOurCookie } from "./buying";

// Finding coffee and roasteries (Web group 1), and everything a visitor can ask for without an account.

/** What a browser says about itself. It is only ever turned into a fingerprint of the day. */
const browserOf = (app: App, request: FastifyRequest): string =>
  `${addressOf(app.config, request)}|${request.headers["user-agent"] ?? ""}`;

export function findingRoutes(open: Open, app: App) {
  const { shop: pages } = app.pages;

  open(shopStatus, async () => ({
    ...(await pages.status()),
    company: {
      address: app.config.postalAddress,
      phone: app.config.supportPhone,
      email: app.config.mail.replyTo,
    },
    signInWith: [
      ...(app.config.apple ? (["apple"] as const) : []),
      ...(app.config.google ? (["google"] as const) : []),
    ],
  }));
  open(publicAddresses, () => pages.addresses());
  open(home, async ({ who, query }) => {
    const { live, ...page } = await pages.home(who, query);
    return { ...page, live: live && { ...live, state: sent(live.state) } };
  });
  open(tasteMatches, async ({ who, query }) => pages.tasteMatches(who, query));
  open(howItWorks, async ({ query }) => pages.how(query.market));
  open(listCoffees, async ({ who, query }) => pages.coffees(who, query));
  const seen = (me: SignedIn | null, request: FastifyRequest): Visitor => ({
    person: personOf(me),
    cameFrom: cameFrom(request),
  });
  open(getCoffee, async ({ who, me, params, query, request }) =>
    pages.coffee(who, params.shop, params.coffee, query.near, seen(me, request)),
  );
  open(listRoasters, async ({ who, query }) => pages.roasters(who, query));
  open(getRoaster, async ({ who, me, params, query, request }) =>
    pages.roaster(who, params.shop, query.near, seen(me, request)),
  );
  open(getArea, async ({ who, params, query }) => pages.area(who, query.market, params.area));
  open(listCities, async ({ query }) => pages.cities(query.q));
  open(listAreas, async ({ query }) => pages.areas(query.market, query.q));
  open(search, async ({ who, query }) => pages.search(who, query));

  open(findShopLink, async ({ params }) => {
    const found = await app.people.shopByLink(params.name.toLowerCase());
    if (!found) throw new NotFound("link");
    return { slug: found.slug, market: found.market };
  });
  open(openShopLink, async ({ params, body, request, reply }) => {
    const found = await app.people.shopByLink(params.name.toLowerCase());
    if (!found) throw new NotFound("link");
    const all = { ...cameFrom(request), [found.id]: body.how === "qr" ? "roastery_qr" : "roastery_link" };
    const text = Object.entries(all)
      .slice(-20)
      .map(([id, how]) => `${how === "roastery_qr" ? "q" : "l"}${id}`)
      .join(".");
    setOurCookie(app, reply, FROM_COOKIE, text, 90);
    const kind = body.how === "qr" ? "qr_scan" : "link_open";
    await app.seeListing(found.slug, kind, browserOf(app, request));
    return done;
  });

  open(joinWaitlist, async ({ who, me, body }) => {
    const wish: WaitFor | null =
      body.about === "product_back"
        ? body.productId
          ? { about: body.about, productId: body.productId }
          : null
        : body.about === "roastery_back"
          ? body.roasteryId
            ? { about: body.about, roasteryId: body.roasteryId }
            : null
          : body.about === "listing_opens"
            ? body.listing
              ? { about: body.about, listing: body.listing }
              : null
            : body.about === "home_roaster"
              ? { about: body.about }
              : body.words && body.market
                ? { about: body.about, words: body.words, market: body.market }
                : null;
    if (!wish) throw new Refused("invalid_request", { field: "about" });
    await app.askToBeTold(who, { ...personOf(me, body.email), email: body.email ?? me?.email ?? null }, wish);
    return done;
  });
  open(followByEmail, async ({ params, body }) => {
    await app.followByEmail(params.shop, body.email);
    return done;
  });
  open(reportConcern, async ({ body, me }) => {
    await app.reportConcern({ ...body, email: body.email ?? me?.email ?? null });
    return done;
  });
  open(reportListing, async ({ params, body, me }) => {
    await app.reportListing(params.listing, {
      kind: body.kind,
      body: body.body ?? null,
      email: body.email ?? me?.email ?? null,
    });
    return done;
  });
  open(listingSeen, async ({ params, body, request }) => {
    await app.seeListing(params.listing, body.kind, browserOf(app, request));
    return done;
  });

  open(stopEmails, async ({ params, query }) =>
    stopView(await app.stops.stop(params.token, { all: query.all === "1", topic: query.topic ?? null })),
  );
  open(startEmailsAgain, async ({ params, query }) =>
    stopView(await app.stops.startAgain(params.token, query.topic ?? null)),
  );
}

const stopView = (state: StopState) => ({ ...state, others: [...state.others] });
