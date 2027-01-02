import type { App } from "@eightblocks/backend";
import { DESIGN_DAY, type FakeOutside, type World } from "@eightblocks/backend/testing";
import { plainDate } from "@eightblocks/core";
import { sql } from "kysely";

export interface Deps {
  readonly app: App;
  readonly outside: FakeOutside;
  readonly world: World;
  /** Runs what is due. `first` happens before that, and never in the middle of another round. */
  readonly settle: (first?: () => void) => Promise<void>;
  /** A message from another company, signed the way the fakes sign. */
  readonly webhook: (path: string, news: unknown) => Promise<void>;
  /** What went wrong behind the pages. A test ends with none of it. */
  readonly problems: string[];
}
interface TestContext {
  readonly test: {
    getCookies(o: { userId: string }): Promise<readonly { name: string; value: string }[]>;
  };
}

/**
 * What a test can ask for before it opens a page: "given a customer who bought Guji last week". Everything a person can
 * do on a page a test does on the page. This is only for how the world came to be.
 */
export class Given {
  constructor(protected readonly deps: Deps) {}

  /** "Now" for everybody: the server, the jobs, the emails. The browser has its own clock, and no page asks it. */
  async clock({ to, minutes, days }: { to?: string; minutes?: number; days?: number }) {
    const { clock } = this.deps.outside;
    // A job that began at the old time and ended at the new one would believe that it had looked already.
    await this.deps.settle(() => {
      if (to) clock.set(new Date(to));
      if (minutes || days)
        clock.set(new Date(clock.now().getTime() + (minutes ?? 0) * 60_000 + (days ?? 0) * 86_400_000));
    });
    return { now: clock.now().toISOString() };
  }

  async settle() {
    await this.deps.settle();
    return {};
  }

  /** Somebody with an account, and the cookies of a browser in which they are signed in. `passkey`: one of us, who has shown it a moment ago. */
  async signedIn({ email, name, passkey }: { email?: string; name?: string; passkey?: boolean } = {}) {
    const { world, app } = this.deps;
    const known = email ? await world.personBy(email) : null;
    const person = known ?? (await world.person({ ...(email ? { email } : {}), ...(name ? { name } : {}) }));
    const { auth } = app.signIn as unknown as { auth: { $context: Promise<TestContext> } };
    const { test } = await auth.$context;
    const cookies = [...(await test.getCookies({ userId: person.id }))];
    if (passkey) await world.showedPasskey(person.id);
    return { person, cookies };
  }

  /** They have been signed in for longer than a day. The library goes by the clock of the machine, so nobody can wait for that. */
  async oldSession({ email }: { email: string }) {
    const { world } = this.deps;
    const person = await world.personBy(email);
    if (!person) throw new Error(`Nobody is called ${email}`);
    await world.db
      .updateTable("auth_session")
      .set({ created_at: new Date(Date.now() - 25 * 3_600_000) })
      .where("user_id", "=", person.id)
      .execute();
    return {};
  }

  /** Points that somebody has already, from us. */
  async points({ email, points }: { email: string; points: number }) {
    const { world } = this.deps;
    const person = await world.personBy(email);
    if (!person) throw new Error(`Nobody is called ${email}`);
    await world.db
      .insertInto("points_ledger")
      .values({
        user_id: person.id,
        delta: points,
        reason: "adjust",
        created_at: this.deps.outside.clock.now(),
      })
      .execute();
    return {};
  }

  /** The emails that went out, the newest first. */
  async mails({ to }: { to?: string } = {}) {
    await this.deps.settle();
    return this.deps.outside.mailbox.sent.filter((m) => !to || m.to === to).reverse();
  }

  /** The bank is satisfied, or not. */
  async bank({ payment, how }: { payment: string; how: "paid" | "declined" }) {
    const { payments, savedCards } = this.deps.outside;
    if (payment.startsWith("setup_")) savedCards.bankSays(payment, how);
    else payments.finish(payment, how);
    await this.deps.settle();
    return {};
  }

  /** A company we lean on does not answer. `their_answer`: it charges the card, and the line breaks before we hear of it. */
  async silent({ who, on }: { who: "payments" | "their_answer" | "labels" | "mail"; on: boolean }) {
    const { payments, savedCards, labels, mailbox } = this.deps.outside;
    if (who === "their_answer") payments.breaks = on;
    if (who === "payments") {
      payments.silent = on;
      savedCards.silent = on;
    }
    if (who === "labels") labels.silent = on;
    if (who === "mail") mailbox.silent = on;
    // It was asked for, so it is no problem.
    const { problems } = this.deps;
    if (!on) problems.splice(0, problems.length, ...problems.filter((p) => !p.includes("does not answer")));
    return {};
  }

  /** Changes rows of one table. For what no page of ours can do yet, and for what comes from outside. */
  async change({
    table,
    where,
    set,
  }: {
    table: string;
    where: Record<string, unknown>;
    set: Record<string, unknown>;
  }) {
    await this.deps.world.change(table, where, set);
    return {};
  }

  /** Every place in this roast is taken. */
  async fullRoast({ shop, coffee, on }: { shop: string; coffee: string; on: string }) {
    await this.order({
      email: "early@example.com",
      name: "Early Bird",
      lines: [{ coffee: `${shop}/${coffee}` }],
    });
    await this.deps.world.run(sql`
      update roast r set max_bags = 1 from roastery s
      where s.id = r.roastery_id and s.slug = ${shop} and r.roast_on = ${on}`);
    return {};
  }

  /**
   * An order that is placed and paid, made the way the website makes it. For tests about what comes after.
   * A coffee is "blue-door/ethiopia-guji-hambela". Every email pays with its own card.
   */
  async order(o: {
    readonly email: string;
    readonly name?: string;
    readonly lines: readonly {
      readonly coffee: string;
      readonly size?: string;
      readonly grind?: string;
      readonly quantity?: number;
      readonly from?: "shelf" | "roast";
    }[];
    /** Shops that ship. All others hand it over. */
    readonly ship?: readonly string[];
    readonly address?: {
      readonly street: string;
      readonly city?: string;
      readonly postalCode?: string;
      /** "It is right, use it". So the mail is not asked, unless this is false. */
      readonly overruled?: boolean;
    };
    readonly card?: string;
    /** Through the shop's own code or link. */
    readonly own?: boolean;
    readonly trips?: "one" | "two";
    /** "Use 184P" is on. */
    readonly usePoints?: boolean;
    /** "Send it regularly", by somebody with an account. */
    readonly everyWeeks?: 1 | 2 | 4;
    /** The word of a friend's link that was opened in their browser before. */
    readonly invitedBy?: string;
    /** For somebody else, shipped. With `ask` they say where it goes, otherwise `address` is theirs. */
    readonly gift?: { readonly to: string; readonly note?: string; readonly ask?: string };
    /** Not in a roast before this day. */
    readonly notBefore?: string;
  }) {
    const { app, world, settle } = this.deps;
    const person = await world.personBy(o.email);
    const lines = [];
    const shops = new Map<string, string>();
    for (const l of o.lines) {
      const [shop = "", coffee = ""] = l.coffee.split("/");
      const found = await world.db
        .selectFrom("product_variant as v")
        .innerJoin("product as p", "p.id", "v.product_id")
        .innerJoin("roastery as r", "r.id", "p.roastery_id")
        .select(["v.id", "v.ready_quantity", "r.id as shop_id"])
        .where("r.slug", "=", shop)
        .where("p.slug", "=", coffee)
        .where("v.size_label", "=", l.size ?? "12 oz")
        .executeTakeFirstOrThrow();
      shops.set(shop, found.shop_id);
      lines.push({
        variantId: found.id,
        grind: l.grind ?? "whole_bean",
        quantity: l.quantity ?? 1,
        from: l.from ?? (found.ready_quantity > 0 && !o.gift ? ("shelf" as const) : ("roast" as const)),
        saw: null,
        ...(o.notBefore ? { notBefore: plainDate(o.notBefore) } : {}),
      });
    }
    const who = { userId: person?.id ?? null, email: o.email };
    if (o.everyWeeks && person) await app.me.openCardFields(person.id, { offerToKeep: false });
    const { checkoutId, bag } = await app.startCheckout({
      person: who,
      cameFrom: o.own
        ? Object.fromEntries([...shops.values()].map((id) => [id, "roastery_link" as const]))
        : {},
      lines,
      shops: [...shops].map(([slug, id]) => ({
        roasteryId: id,
        get: o.gift || o.ship?.includes(slug) ? ("shipping" as const) : ("pickup" as const),
        trips: o.trips ?? ("one" as const),
      })),
      name: o.name ?? person?.name ?? "Dana Kim",
      address:
        (o.ship?.length || o.gift) && !o.gift?.ask
          ? {
              recipient: o.gift?.to ?? o.name ?? "Dana Kim",
              street: o.address?.street ?? "2718 W Palmer St, Apt 2",
              unit: null,
              city: o.address?.city ?? "Chicago",
              region: "IL",
              postalCode: o.address?.postalCode ?? "60647",
              overruled: o.address?.overruled ?? true,
            }
          : null,
      usePoints: o.usePoints ?? false,
      everyWeeks: o.everyWeeks ?? null,
      invitedBy: o.invitedBy ?? null,
      gift: o.gift ? { to: o.gift.to, note: o.gift.note ?? null, ask: o.gift.ask ?? null } : null,
      insteadOf: null,
    });
    const answer = await app.pay({
      checkoutId,
      cardToken: `card_${o.card ?? cardFor(o.email)}`,
      total: bag.total,
      returnUrl: "",
    });
    if (answer.status !== "paid") throw new Error(`The order was not paid: ${JSON.stringify(answer)}`);
    await settle();
    const orders = await world.db
      .selectFrom("orders as o")
      .innerJoin("roastery as r", "r.id", "o.roastery_id")
      .select(["o.id", "o.number", "r.slug"])
      .where("o.checkout_id", "=", checkoutId)
      .orderBy("o.number")
      .execute();
    const regular = await world.db
      .selectFrom("subscription_turn")
      .select("subscription_id as id")
      .where("checkout_id", "=", checkoutId)
      .executeTakeFirst();
    return { checkoutId, orders, number: orders[0]?.number ?? "", regular: regular?.id ?? null };
  }

  /** The shop is away, until this day or without an end. */
  async pause({ shop, until, why }: { shop: string; until?: string; why?: string }) {
    await this.deps.world.run(sql`
      update roastery set status = 'paused', paused_at = ${this.deps.outside.clock.now()},
        paused_until = ${until ?? null}, pause_reason = ${why ?? null}
      where slug = ${shop}`);
    return {};
  }

  /** What was counted on the page of a roastery. */
  async listingEvents({ shop }: { shop: string }) {
    const rows = await this.deps.world.db
      .selectFrom("listing_event as e")
      .innerJoin("listing as l", "l.id", "e.listing_id")
      .select("e.kind")
      .where("l.slug", "=", shop)
      .execute();
    return { kinds: rows.map((r) => r.kind) };
  }

  get start() {
    return DESIGN_DAY;
  }
}

/** The same person has the same card, and two people never share one. */
function cardFor(email: string): string {
  let n = 7;
  for (const c of email) n = (n * 31 + c.charCodeAt(0)) % 1_000_000_000;
  return `4242${String(n).padStart(12, "0")}`;
}
