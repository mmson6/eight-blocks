import { readFileSync } from "node:fs";
import { sql } from "kysely";
import { GivenUs } from "./given-us";

const LICENSE = new URL("../../../assets/demo/counter.jpg", import.meta.url);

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
      insert into notify_request (listing_id, email, created_at)
      select l.id, 'wants' || n || '@example.com', ${now} from listing l, generate_series(1, ${o.asked ?? 0}::int) n
      where l.slug = ${o.listing}`);
    return {};
  }
}
