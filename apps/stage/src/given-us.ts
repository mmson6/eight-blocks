import { plainDate } from "@hereabouts/core";
import { sql } from "kysely";
import { GivenShop } from "./given-shop";

const US = { email: "mike@hereabouts.example" } as const;

/** What one of us decided, and what a bank, a phone and a website answered. */
export class GivenUs extends GivenShop {
  private async shopId(slug: string): Promise<string> {
    const r = await this.deps.world.db
      .selectFrom("roastery")
      .select("id")
      .where("slug", "=", slug)
      .executeTakeFirstOrThrow();
    return r.id;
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

  /** How often this shop sends its sales tax form. */
  async taxForm({ shop, every }: { shop: string; every: "month" | "quarter" | "year" }) {
    await this.deps.world.run(sql`
      insert into numbers_setting (roastery_id, sales_tax_every)
      select id, ${every} from roastery where slug = ${shop}
      on conflict (roastery_id) do update set sales_tax_every = excluded.sales_tax_every`);
    return {};
  }
}
