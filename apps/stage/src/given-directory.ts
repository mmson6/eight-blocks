import { readFileSync } from "node:fs";
import { cents, plainDate } from "@eightblocks/core";
import { sql } from "kysely";
import { GivenUs } from "./given-us";

const LICENSE = new URL("../../../assets/demo/counter.jpg", import.meta.url);
const COUNTER = ["storefront", "shelf"].map((n) => new URL(`../../../assets/demo/${n}.jpg`, import.meta.url));
const MIKE = "mike@eightblocks.example";

/** What people do around a page that nobody has claimed: they look, go on, miss a roastery, or say that it is theirs. */
export class GivenDirectory extends GivenUs {
  /** Somebody says that a page is theirs, and proves it in a way that one of us has to look at. */
  async claims(o: {
    listing: string;
    email: string;
    name: string;
    how: "license" | "instagram" | "in_person";
    says?: "owner" | "works_there";
    at?: string;
  }) {
    const { app } = this.deps;
    const { person } = await this.signedIn({ email: o.email, name: o.name });
    const who = { userId: person.id, email: person.email };
    const { id } = await app.startClaim(who, {
      listingSlug: o.listing,
      name: o.name,
      says: o.says ?? "owner",
    });
    if (o.how === "license") {
      const paper = await app.sendPaper(
        { kind: "user", userId: person.id },
        "license",
        new Uint8Array(readFileSync(LICENSE)),
      );
      await app.claimForPerson(who, id, { method: "license", uploadId: paper.id, number: "2901177" });
    } else if (o.how === "in_person") {
      await app.claimForPerson(who, id, { method: "in_person", callAt: o.at ? new Date(o.at) : null });
    } else await app.claimForPerson(who, id, { method: "instagram" });
    await this.deps.settle();
    return { id };
  }

  /**
   * One of us stood at their counter and typed the shop in (Web 10.23): the page with two photos, two coffees, Monday as the
   * roast day, pickup and boxes, and the license. With `to` the button went out as well.
   */
  async typedIn(o: { listing: string; to?: string; name?: string; message?: string; visitedOn?: string }) {
    const { app } = this.deps;
    const { person } = await this.signedIn({ email: MIKE });
    const { slug } = await app.preparedShops.begin(
      { email: MIKE },
      o.listing,
      plainDate(o.visitedOn ?? "2027-04-14"),
    );
    const me = { userId: person.id, shopId: await this.shopId(slug) };
    const who = { kind: "user", userId: person.id } as const;
    const bytes = (file: URL) => new Uint8Array(readFileSync(file));
    const photos: { id: null; upload: string }[] = [];
    for (const file of COUNTER) {
      const sent = await app.sendPicture(who, "shop", bytes(file), me.shopId);
      photos.push({ id: null, upload: sent.id });
    }
    await app.savePage(me, {
      story: "We roast on Mondays, and the door is open while we do.",
      phone: "(773) 555-0161",
      photos,
    });
    await app.saveBusiness(me, {
      legalName: "Kedzie Roasting Works LLC",
      legalAddress: "3401 N Kedzie Ave, Chicago, IL 60618",
      taxAccount: "4398-1127",
    });
    const paper = await app.sendPaper(who, "license", bytes(LICENSE), me.shopId);
    await app.sendLicense(me, {
      kind: "retail_food",
      number: "2907731",
      uploadId: paper.id,
      validUntil: plainDate("2028-12-31"),
    });
    await app.savePlace(me, {
      pickup: true,
      ships: true,
      hours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens: 7 * 60, closes: 17 * 60 })),
    });
    const { id: day } = await app.saveRoastDay(me, {
      id: null,
      weekday: 1,
      everyWeeks: 1,
      closes: { daysBefore: 1, at: 18 * 60 },
      pickup: { daysAfter: 1, at: 9 * 60 },
      boxesLeave: { daysAfter: 1, at: null },
      maxBags: null,
      coffees: [],
    });
    for (const [name, taste, notes, price] of [
      ["Colombia Huila", "chocolate_nutty", ["red apple", "caramel"], 2100],
      ["Kedzie House", "bold_dark", ["cocoa", "molasses"], 1900],
    ] as const) {
      await app.addCoffee(me, {
        name,
        taste,
        notes,
        price: cents(price),
        grams: 340,
        days: [day],
        publish: true,
        origin: null,
        producer: null,
        process: null,
        variety: null,
        roastLevel: null,
        upload: null,
        copyOf: null,
      });
    }
    if (o.to) {
      await app.preparedShops.send({ email: MIKE }, slug, {
        to: o.to,
        personName: o.name ?? "Kim",
        message: o.message ?? null,
      });
    }
    await this.deps.settle();
    return { slug };
  }

  /** Somebody did not find their roastery (Web 6.13). */
  async suggests(o: { name: string; address: string; web?: string; person: string; email: string }) {
    await this.deps.app.suggestRoastery({
      name: o.name,
      address: o.address,
      web: o.web ?? null,
      personName: o.person,
      email: o.email,
    });
    await this.deps.settle();
    return {};
  }

  /** Somebody says that something on a page is wrong, or wants it gone (Web 6.23). */
  async pageIsWrong(o: {
    listing: string;
    kind: "facts" | "closed_for_good" | "does_not_roast" | "old_price" | "remove_my_page";
    body?: string;
    email?: string;
  }) {
    await this.deps.app.reportListing(o.listing, {
      kind: o.kind,
      body: o.body ?? null,
      email: o.email ?? null,
    });
    await this.deps.settle();
    return {};
  }

  /** So many people looked at a page in the last days, and so many of them did something there. */
  async looked(o: { listing: string; viewed: number; website?: number; nearby?: number; asked?: number }) {
    const now = this.deps.outside.clock.now();
    const event = (kind: string, n: number) => sql`
      insert into listing_event (listing_id, market_id, kind, visitor_key, occurred_at)
      select l.id, l.market_id, ${kind}, ${kind} || n, ${now}::timestamptz - make_interval(hours => n * 7)
      from listing l, generate_series(1, ${n}::int) n where l.slug = ${o.listing}`;
    await this.deps.world.run(event("view", o.viewed));
    await this.deps.world.run(event("outbound_click", o.website ?? 0));
    await this.deps.world.run(event("nearby_roastery_click", o.nearby ?? 0));
    await this.deps.world.run(sql`
      insert into waitlist (kind, listing_id, email, created_at)
      select 'listing_opens', l.id, 'wants' || n || '@example.com', ${now} from listing l, generate_series(1, ${o.asked ?? 0}::int) n
      where l.slug = ${o.listing}`);
    return {};
  }
}
