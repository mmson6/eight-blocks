import { firstOfUs, loadPlaces } from "@eightblocks/adapters";
import { NEIGHBORHOODS } from "@eightblocks/backend/testing";
import { canAs, cents, plainDate } from "@eightblocks/core";
import { sql } from "kysely";
import { GivenShop } from "./given-shop";

const US = { email: "mike@eightblocks.example" } as const;

/** What one of us decided, and what a bank, a phone and a website answered. */
export class GivenUs extends GivenShop {
  protected async shopId(slug: string): Promise<string> {
    const r = await this.deps.world.db
      .selectFrom("roastery")
      .select("id")
      .where("slug", "=", slug)
      .executeTakeFirstOrThrow();
    return r.id;
  }

  /** Somebody new on our staff list, without a passkey yet. */
  async hired({ email, name }: { email: string; name: string }) {
    await this.deps.world.db
      .insertInto("our_staff")
      .values({
        email,
        name,
        can: "answer_customers",
        added_by: US.email,
        added_at: this.deps.outside.clock.now(),
      })
      .execute();
    return {};
  }

  /** Milwaukee, with two roasters on its map: we say that it opens soon, or it is open. */
  async secondCity({ state }: { state: "soon" | "open" }) {
    const { app, world } = this.deps;
    const { slug } = await app.ourCities.add(US, {
      name: "Milwaukee",
      timeZone: "America/Chicago",
      center: { city: "Milwaukee", region: "WI", postalCode: "53202" },
    });
    await world.run(sql`
      insert into listing (market_id, slug, name, city, region, lat, lng, status)
      select m.id, x.slug, x.name, 'Milwaukee', 'WI', x.lat, x.lng, 'public_info'
      from market m, (values ('lakeside-roasters', 'Lakeside Roasters', 43.05, -87.9),
                             ('third-ward-coffee', 'Third Ward Coffee', 43.03, -87.91)) x (slug, name, lat, lng)
      where m.slug = ${slug}`);
    await world.run(sql`
      insert into sales_tax_rule (region, valid_from, due_day, monthly_above_cents, quarterly_above_cents,
                                  marketplace_from_cents, source_url, checked_on)
      values ('WI', '2027-01-01', 20, 20000, 5000, 10000000, 'https://www.revenue.wi.gov', '2027-04-01')`);
    if (state === "open") await app.ourCities.open(US, slug);
    else await app.ourCities.announce(US, slug, true);
    await this.deps.settle();
    return { slug };
  }

  /** We looked at the newest license of a shop. */
  async paper({
    shop,
    yes = true,
    kind,
    until,
    note,
  }: {
    shop: string;
    yes?: boolean;
    kind?: "retail_food" | "wholesale_food" | "renewal_receipt" | "organic";
    until?: string;
    note?: string;
  }) {
    const p = await this.deps.world.db
      .selectFrom("roastery_license")
      .select(["id", "valid_until"])
      .where("roastery_id", "=", await this.shopId(shop))
      .where("status", "=", "pending")
      .orderBy("created_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    const holds = until ?? p.valid_until;
    await this.deps.app.decidePaper(US, p.id, {
      yes,
      kind: kind ?? null,
      validUntil: holds ? plainDate(String(holds)) : null,
      note: note ?? null,
    });
    await this.deps.settle();
    return {};
  }

  /** "Yes, open on Apr 19", or what has to change first. */
  async opening({ shop, yes = true, change }: { shop: string; yes?: boolean; change?: string }) {
    await this.deps.app.answerOpening(US, await this.shopId(shop), { yes, whatToChange: change ?? null });
    await this.deps.settle();
    return {};
  }

  /** Somebody signed in says that they work at a shop, or that it is theirs. */
  async asks(o: { listing: string; email: string; name: string; says?: "owner" | "works_there" }) {
    const { person } = await this.signedIn({ email: o.email, name: o.name });
    const step = await this.deps.app.startClaim(
      { userId: person.id, email: person.email },
      { listingSlug: o.listing, name: o.name, says: o.says ?? "works_there" },
    );
    await this.deps.settle();
    return { id: step.id, step: step.step };
  }

  /** A shop has sent us its new license. `paper` says what we think of it. */
  async newLicense({ shop }: { shop: string }) {
    await this.deps.world.run(sql`
      insert into roastery_license (roastery_id, kind, number, file_key, valid_until, created_at)
      select id, 'retail_food', '2901178', 'private/licenses/demo.jpg', '2029-05-31', ${this.deps.outside.clock.now()}
      from roastery where slug = ${shop}`);
    return {};
  }

  /** A page that was claimed, with everything an owner does before the last button, and its day is asked for. */
  async almostOpen(o: { listing: string; email: string; name: string; on?: string; asks?: boolean }) {
    const { app, world } = this.deps;
    const { person } = await this.signedIn({ email: o.email, name: o.name });
    const who = { userId: person.id, email: person.email };
    const claim = await app.startClaim(who, { listingSlug: o.listing, name: o.name, says: "owner" });
    if (claim.step !== "yours") await app.decideClaim(US, claim.id, true, null);
    const me = { userId: person.id, shopId: await this.shopId(o.listing) };
    await app.saveBusiness(me, {
      legalName: `${o.name} LLC`,
      legalAddress: "2200 N Halsted St, Chicago, IL 60614",
      taxAccount: "4417-2201",
    });
    await world.run(sql`
      insert into roastery_license (roastery_id, kind, number, file_key, valid_until, created_at)
      values (${me.shopId}, 'retail_food', '2901177', 'private/licenses/demo.jpg', '2028-01-15',
              ${this.deps.outside.clock.now()})`);
    await app.savePlace(me, { pickup: true });
    const { id: day } = await app.saveRoastDay(me, {
      id: null,
      weekday: 2,
      everyWeeks: 1,
      closes: { daysBefore: 1, at: 18 * 60 },
      pickup: { daysAfter: 1, at: 9 * 60 },
      boxesLeave: { daysAfter: 1, at: null },
      maxBags: null,
      coffees: [],
    });
    await app.addCoffee(me, {
      name: "Kenya Karimikui",
      taste: "fruity_bright",
      notes: [],
      price: cents(2300),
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
    const { version, offer } = await app.pages.joining.agreement({
      who: { kind: "user", userId: person.id },
      shopId: me.shopId,
      role: "owner",
      can: canAs("owner"),
    });
    await app.signAgreement(me, { version, planCode: offer.planCode, name: o.name, title: "Owner" });
    if (o.asks !== false) await app.askToOpen(me, plainDate(o.on ?? "2027-04-19"));
    await this.deps.settle();
    return {};
  }

  /** We compared the paper, read the message, or stood in the shop. */
  async claim({ listing, yes = true, note }: { listing: string; yes?: boolean; note?: string }) {
    const c = await this.deps.world.db
      .selectFrom("listing_claim as c")
      .innerJoin("listing as l", "l.id", "c.listing_id")
      .select("c.id")
      .where("l.slug", "=", listing)
      .where("c.status", "in", ["pending", "waiting_owner"])
      .orderBy("c.created_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    await this.deps.app.decideClaim(US, c.id, yes, note ?? null);
    await this.deps.settle();
    return {};
  }

  /** We answer the newest letter of this person (Web 10.21), or without an address the newest one of all. */
  async weAnswer({ email, body, close = false }: { email?: string; body: string; close?: boolean }) {
    const talk = await this.deps.world.db
      .selectFrom("support_thread as t")
      .leftJoin("auth_user as u", "u.id", "t.user_id")
      .select("t.id")
      .$if(email !== undefined, (q) =>
        q.where((e) => e.or([e("t.email", "=", email ?? ""), e("u.email", "=", email ?? "")])),
      )
      .orderBy("t.last_line_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    await this.deps.app.ourLetters.answer(US, talk.id, { body, close, from: null });
    await this.deps.settle();
    return {};
  }

  /** The owner has filled in the form of the payment company. An account ending in 0000 sends every payout back. */
  async shopBank({ shop, last4 = "2207" }: { shop: string; last4?: string }) {
    const r = await this.deps.world.db
      .selectFrom("roastery")
      .select("stripe_account_id")
      .where("slug", "=", shop)
      .executeTakeFirstOrThrow();
    if (!r.stripe_account_id) throw new Error(`${shop} has not opened the form of its bank yet`);
    this.deps.outside.payouts.connect(r.stripe_account_id, last4);
    await this.deps.settle();
    return {};
  }

  /** Nobody has a bank for this shop yet. */
  async noBank({ shop }: { shop: string }) {
    await this.deps.world.run(sql`
      update roastery set stripe_account_id = null, payouts_enabled = false, bank_last4 = null where slug = ${shop}`);
    return {};
  }

  /** The license of this shop holds until this day. */
  async license({ shop, until }: { shop: string; until: string }) {
    await this.deps.world.run(sql`
      update roastery_license set valid_until = ${until} where roastery_id = ${await this.shopId(shop)}`);
    return {};
  }

  /** `pnpm first-of-us`, on the day the site goes online. */
  async firstOfUs(who: { email: string; name: string }) {
    return { is: await firstOfUs(this.deps.world.db, who, this.deps.outside.clock.now()) };
  }

  /** `pnpm places`, with the few ZIP codes of our samples. */
  async places() {
    return loadPlaces(this.deps.world.db, {
      city: "chicago",
      codes: NEIGHBORHOODS.map((n) => ({
        code: n.zip,
        town: "town" in n ? n.town : "Chicago",
        region: "IL",
        lat: n.at[0],
        lng: n.at[1],
      })),
      places: NEIGHBORHOODS.map((n) => ({
        name: n.name,
        kind: "town" in n ? ("suburb" as const) : ("city_area" as const),
        codes: [n.zip],
      })),
    });
  }

  /** This shop opened then: its fees began at that moment. */
  async openedAt({ shop, at }: { shop: string; at: string }) {
    await this.deps.world.run(sql`
      update roastery_fee_assignment set starts_at = ${at} where roastery_id = ${await this.shopId(shop)}`);
    return {};
  }

  /** Today's fees of this shop end at midnight before this day. */
  async feesUntil({ shop, until }: { shop: string; until: string }) {
    await this.deps.world.run(sql`
      update roastery_fee_assignment f set told_at = '2027-01-01', ends_at = ${until}::date::timestamp at time zone r.timezone
      from roastery r where r.id = f.roastery_id and r.slug = ${shop}`);
    return {};
  }

  /** Whoever paid for this order went to their bank. `what`: only about the postage that was paid later. */
  async dispute({ number, what = "order" }: { number: string; what?: "order" | "postage" }) {
    const c = await this.deps.world.db
      .selectFrom("orders as o")
      .innerJoin("checkout as c", "c.id", "o.checkout_id")
      .leftJoin("postage_payment as p", "p.order_id", "o.id")
      .select(["c.stripe_payment_intent_id as order", "p.stripe_payment_intent_id as postage"])
      .where("o.number", "=", number)
      .executeTakeFirstOrThrow();
    const id = this.deps.outside.payments.disputed(c[what] ?? "", { answerDays: 7 });
    await this.deps.settle();
    return { id };
  }

  /** The bank has read our answer, or heard nothing. */
  async bankDecides({ number, how }: { number: string; how: "won" | "lost" }) {
    const d = await this.deps.world.db
      .selectFrom("bank_dispute as d")
      .innerJoin("orders as o", "o.checkout_id", "d.checkout_id")
      .select("d.stripe_dispute_id")
      .where("o.number", "=", number)
      .executeTakeFirstOrThrow();
    this.deps.outside.payments.bankDecides(d.stripe_dispute_id, how);
    await this.deps.settle();
    return {};
  }

  /** An app below this version asks for the new one. */
  async oldestApp({ version, app }: { version: string; app: "customer" | "roaster" }) {
    await this.deps.app.ourSwitches.oldestApp(US, version, app);
    return {};
  }

  /** The money is at the bank. */
  async payoutArrives({ id }: { id: string }) {
    this.deps.outside.payouts.arrives(id);
    await this.deps.settle();
    return {};
  }

  /** Calls a voice made, the newest first. */
  async calls() {
    await this.deps.settle();
    return [...this.deps.outside.phone.calls].reverse();
  }

  /** What somebody reads on a website from now on. */
  async website({ host, words }: { host: string; words: string }) {
    this.deps.outside.webPages.pages.set(host, words);
    return {};
  }

  /** A new version of the agreement. */
  async agreement({ version, startsOn, changes }: { version: string; startsOn: string; changes: string[] }) {
    await this.deps.world.run(sql`
      insert into agreement_version (version, starts_on, file_key, changes, told_at)
      values (${version}, ${startsOn}, ${`agreements/${version}.pdf`}, ${changes},
              ${new Date(new Date(`${startsOn}T15:00:00Z`).getTime() - 31 * 86_400_000)})`);
    return {};
  }

  /** On this day Stripe has something that our books do not know, so the payouts stopped by themselves. */
  async booksDiffer({ day, cents = -500 }: { day: string; cents?: number }) {
    const at = this.deps.outside.clock.now();
    const differences = [{ what: "refund", ref: "re_by_hand", theirs: cents, ours: null }];
    await this.deps.world.run(sql`
      insert into stripe_day (day, lines, fees_cents, to_bank_cents, differences, checked_at)
      values (${day}, 1, 0, 0, ${JSON.stringify(differences)}, ${at})`);
    await this.deps.world.run(sql`
      update switch set enabled = false, changed_by = 'the books', changed_at = ${at} where key = 'send_payouts'`);
    return {};
  }

  /** How often this shop sends its sales tax form. */
  async taxForm({ shop, every }: { shop: string; every: "month" | "quarter" | "year" }) {
    await this.deps.world.run(sql`
      insert into numbers_setting (roastery_id, sales_tax_every)
      select id, ${every} from roastery where slug = ${shop}
      on conflict (roastery_id) do update set sales_tax_every = excluded.sales_tax_every`);
    return {};
  }
}
