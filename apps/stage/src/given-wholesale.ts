import {
  addDays,
  addMonths,
  type CompanyKind,
  cents,
  dueOn,
  monthOf,
  type Pays,
  type PlainDate,
  plainDate,
  SYSTEM,
  type Tx,
  type WholesaleAccount,
} from "@eightblocks/core";
import { sql } from "kysely";
import { GivenDirectory } from "./given-directory";

/** The city's numbers, as the page of the roaster shows them. */
const RATES = { firstBps: 1000, laterBps: 500, firstMonths: 12 };
const PRICES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "blue-door": {
    "House Espresso": 6200,
    "Brazil Cerrado": 5800,
    "Ethiopia Guji Hambela": 7400,
    "Honduras Marcala": 5900,
    "Decaf Peru Cajamarca": 7200,
  },
  "cedar-and-sons": { "Peru San Ignacio": 6100, "Costa Rica Tarrazú": 6600 },
  "north-branch": { "Mexico Chiapas": 6400 },
};

interface CompanyWish {
  readonly email: string;
  readonly name: string;
  readonly kind?: CompanyKind;
  readonly drinkers?: number;
  readonly sellsItOn?: boolean;
  readonly street?: string;
  readonly zip?: string;
  /** Roasters that have said yes to it already. */
  readonly at?: readonly string[];
}

/** Businesses, their roasters, and what they have ordered (docs/WHOLESALE.md). */
export class GivenWholesale extends GivenDirectory {
  private system<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.deps.app.unit.run(SYSTEM, work);
  }
  private get at(): Date {
    return this.deps.outside.clock.now();
  }

  /** Blue Door brings it within three miles, Cedar & Sons mails it, North Branch has it fetched. Each with its price list. */
  async suppliers({ shops = Object.keys(PRICES) }: { shops?: readonly string[] } = {}) {
    const { app, world } = this.deps;
    for (const slug of shops) {
      const member = await this.member(slug);
      await app.wholesaleAccounts.saveOffer(
        member,
        {
          takesNew: true,
          deliversMiles: slug === "blue-door" ? 3 : null,
          ships: slug === "cedar-and-sons",
          pickup: slug === "north-branch",
          samples: true,
          howToPay:
            slug === "blue-door" ? "Check to Blue Door Roasters LLC, or a transfer to First Bank." : null,
        },
        RATES,
      );
      const rows = await world.db
        .selectFrom("product")
        .select(["id", "name"])
        .where("roastery_id", "=", member.shopId)
        .execute();
      for (const [name, price] of Object.entries(PRICES[slug] ?? {})) {
        const coffee = rows.find((r) => r.name === name);
        if (!coffee) throw new Error(`${slug} has no ${name}`);
        await app.wholesaleAccounts.addCoffee(member, { productId: coffee.id, price: cents(price) });
      }
    }
    return {};
  }

  /** The row of a price list. */
  async row({ shop = "blue-door", coffee }: { shop?: string; coffee: string }) {
    const row = await this.deps.world.db
      .selectFrom("wholesale_coffee as w")
      .innerJoin("roastery as r", "r.id", "w.roastery_id")
      .select("w.id")
      .where("r.slug", "=", shop)
      .where("w.name", "=", coffee)
      .where("w.removed_at", "is", null)
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /** Somebody opened a business account, and these roasters have said yes. */
  async company(o: CompanyWish) {
    const { app, world } = this.deps;
    const person = (await world.personBy(o.email)) ?? (await world.person({ email: o.email }));
    const { slug } = await app.companies.open(person.id, {
      market: "chicago",
      broughtBy: null,
      name: o.name,
      kind: o.kind ?? "office",
      drinkers: o.drinkers ?? 12,
      sellsItOn: o.sellsItOn ?? false,
      address: {
        street: o.street ?? "2333 W Fullerton Ave",
        unit: null,
        city: "Chicago",
        region: "IL",
        postalCode: o.zip ?? "60647",
      },
      overruled: true,
      deliverNote: null,
      email: o.email,
      phone: null,
      grind: "whole_bean",
    });
    for (const shop of o.at ?? []) {
      const { shopId } = await this.member(shop);
      await this.system(async (tx) => {
        const company = await tx.wholesale.company({ slug });
        if (!company) throw new Error(`No ${slug}`);
        await tx.wholesale.addAccount({
          shopId,
          companyId: company.id,
          status: "open",
          broughtBy: "eightblocks",
          pays: "here",
          payDays: null,
          rates: {
            firstBps: RATES.firstBps,
            laterBps: RATES.laterBps,
            firstUntil: addMonths(plainDate(this.at.toISOString().slice(0, 10)), RATES.firstMonths),
          },
          certificateFrom: null,
          certificateKey: null,
          toldEndOf: null,
          note: null,
          askedWords: null,
          askedAt: this.at,
          openedAt: this.at,
        });
      });
    }
    await this.deps.settle();
    return { slug };
  }

  /** A business that a roaster typed in itself. Nobody of it has an account here. */
  async ownAccount(o: {
    readonly shop?: string;
    readonly name: string;
    readonly email: string;
    readonly kind?: CompanyKind;
    readonly pays?: Pays;
    readonly payDays?: number;
    readonly sellsItOn?: boolean;
    readonly certificateFrom?: string;
    readonly street?: string;
  }) {
    const member = await this.member(o.shop ?? "blue-door");
    const pays = o.pays ?? "delivery";
    const id = await this.deps.app.wholesaleAccounts.add(member, {
      name: o.name,
      kind: o.kind ?? "cafe",
      drinkers: null,
      sellsItOn: o.sellsItOn ?? true,
      address: {
        street: o.street ?? "2600 N Milwaukee Ave",
        unit: null,
        city: "Chicago",
        region: "IL",
        postalCode: "60647",
      },
      deliverNote: null,
      email: o.email,
      phone: "3125550142",
      grind: "whole_bean",
      pays,
      payDays: pays === "delivery" ? (o.payDays ?? 30) : null,
      certificateFrom: o.certificateFrom ? plainDate(o.certificateFrom) : null,
      note: null,
    });
    await this.deps.settle();
    return { id };
  }

  /** Bags that went out on a day, and the bill they stand on. "paid": also that bill, on its due day. */
  async delivered(o: {
    readonly account: string;
    readonly shop?: string;
    readonly on: string;
    readonly lines: Readonly<Record<string, number>>;
    readonly bill?: "due" | "on_its_way" | "paid";
  }) {
    const { shopId } = await this.member(o.shop ?? "blue-door");
    const day = plainDate(o.on);
    const at = new Date(`${o.on}T15:00:00Z`);
    const lines: { rowId: string; coffee: string; bags: number }[] = [];
    for (const [coffee, bags] of Object.entries(o.lines))
      lines.push({ rowId: await this.row({ shop: o.shop ?? "blue-door", coffee }), coffee, bags });
    const number = await this.system(async (tx) => {
      const account = await tx.wholesale.account({ id: o.account });
      const company = account && (await tx.wholesale.company({ id: account.companyId }));
      if (!account || !company) throw new Error("No such account");
      const rows = await tx.wholesale.rows([shopId]);
      const own = await tx.wholesale.ownPrices([account.id]);
      const bought = lines.map((l) => {
        const row = rows.find((r) => r.id === l.rowId);
        const price = own.find((p) => p.rowId === l.rowId)?.price ?? row?.price ?? cents(0);
        return {
          rowId: l.rowId,
          productId: row?.productId ?? null,
          name: l.coffee,
          bags: l.bags,
          grams: 2268,
          price,
        };
      });
      const coffee = cents(bought.reduce((n, l) => n + l.bags * l.price, 0));
      const taxBps = company.sellsItOn && account.certificateFrom ? 0 : 150;
      const feeBps = account.broughtBy === "roastery" ? 0 : account.rates.firstBps;
      const order = await tx.wholesale.addOrder({
        accountId: account.id,
        shopId,
        companyId: company.id,
        kind: "order",
        status: "placed",
        regularId: null,
        plannedOn: null,
        roastId: null,
        roastOn: addDays(day, -1),
        openUntil: null,
        getsThere: "delivery",
        goesOutOn: day,
        grind: "whole_bean",
        shipTo: { recipient: company.name, ...company.address },
        event: null,
        words: null,
        lines: bought,
        coffee,
        taxBps,
        tax: cents(Math.round((coffee * taxBps) / 10_000)),
        taxFiledBy: "roastery",
        feeBps,
        placedBy: null,
        placedAt: at,
        createdAt: at,
      });
      await tx.wholesale.saveOrder(order.id, {
        status: "out",
        outAt: at,
        fee: cents(Math.round((coffee * feeBps) / 10_000)),
        billId: await this.billOf(tx, account, day, at),
      });
      const bill = await tx.wholesale.order({ id: order.id }).then((x) => x?.billId ?? "");
      if (o.bill === "on_its_way")
        await tx.wholesale.saveBill(bill, { status: "on_its_way", onItsWayAt: at });
      return order.number;
    });
    return { number };
  }
  private async billOf(tx: Tx, account: WholesaleAccount, on: PlainDate, at: Date): Promise<string> {
    const due = dueOn(account.pays, account.payDays, on);
    const { companyId, shopId } = account;
    return account.pays === "delivery"
      ? tx.wholesale.addBill({ companyId, shopId, issuedOn: on, dueOn: due, at })
      : tx.wholesale.collecting({
          companyId,
          shopId: account.pays === "here" ? null : shopId,
          month: monthOf(on),
          dueOn: due,
          at,
        });
  }

  /** The same bags again and again. */
  async regular(o: {
    readonly account: string;
    readonly shop?: string;
    readonly everyWeeks: 1 | 2 | 4;
    readonly firstOn: string;
    readonly lines: Readonly<Record<string, number>>;
  }) {
    const { shopId } = await this.member(o.shop ?? "blue-door");
    const lines: { rowId: string; bags: number }[] = [];
    for (const [coffee, bags] of Object.entries(o.lines))
      lines.push({ rowId: await this.row({ shop: o.shop ?? "blue-door", coffee }), bags });
    const id = await this.system(async (tx) => {
      const account = await tx.wholesale.account({ id: o.account });
      if (!account) throw new Error("No such account");
      return tx.wholesale.addRegular(
        {
          accountId: account.id,
          shopId,
          companyId: account.companyId,
          everyWeeks: o.everyWeeks,
          anchor: plainDate(o.firstOn),
          lines,
        },
        this.at,
      );
    });
    await this.deps.app.wholesaleClock.plan();
    return { id };
  }

  async accountOf({ company, shop = "blue-door" }: { company: string; shop?: string }) {
    const row = await this.deps.world.db
      .selectFrom("wholesale_account as a")
      .innerJoin("company as c", "c.id", "a.company_id")
      .innerJoin("roastery as r", "r.id", "a.roastery_id")
      .select("a.id")
      .where("c.slug", "=", company)
      .where("r.slug", "=", shop)
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /**
   * The wholesale of Blue Door as it is drawn: an office that found it here, two cafés of its own, a bookshop that asks, and a
   * gallery with an event (Web 13.4 to 13.7, 13.11 to 13.14).
   */
  async wholesale() {
    await this.suppliers();
    const { slug } = await this.company({
      email: "sam@fullertonstudio.example",
      name: "Fullerton Studio",
      at: ["blue-door", "cedar-and-sons"],
    });
    const studio = await this.accountOf({ company: slug });
    await this.delivered({ account: studio, on: "2027-03-12", lines: { "House Espresso": 1 } });
    await this.delivered({ account: studio, on: "2027-03-26", lines: { "House Espresso": 1 } });
    await this.deps.world.run(sql`
      update wholesale_bill set status = 'paid', issued_on = '2027-04-01', paid_at = '2027-04-01T15:00:00Z', paid_with = 'bank'
      where month = '2027-03'`);
    await this.delivered({ account: studio, on: "2027-04-09", lines: { "House Espresso": 1 } });
    await this.regular({
      account: studio,
      everyWeeks: 2,
      firstOn: "2027-04-22",
      lines: { "House Espresso": 1 },
    });

    const corner = await this.ownAccount({
      name: "Corner Table Cafe",
      email: "orders@cornertable.example",
      payDays: 30,
      certificateFrom: "2026-08-01",
    });
    const owner = await this.member("blue-door");
    await this.deps.app.wholesaleAccounts.addCoffee(owner, {
      name: "Corner Table Blend",
      accountId: corner.id,
      price: cents(6000),
    });
    const weekly = { "House Espresso": 5, "Brazil Cerrado": 2 };
    for (const on of ["2027-03-12", "2027-03-19", "2027-03-26", "2027-04-02", "2027-04-09"])
      await this.delivered({ account: corner.id, on, lines: weekly });
    await this.regular({ account: corner.id, everyWeeks: 1, firstOn: "2027-04-22", lines: weekly });

    const oak = await this.ownAccount({
      name: "Oak Table Cafe",
      email: "hello@oaktable.example",
      payDays: 15,
      certificateFrom: "2026-11-15",
      street: "2700 N Kedzie Ave",
    });
    const tuesday = { "Ethiopia Guji Hambela": 1, "Honduras Marcala": 1 };
    const thursday = { "House Espresso": 1, "Brazil Cerrado": 1 };
    await this.delivered({ account: oak.id, on: "2027-04-02", lines: thursday, bill: "on_its_way" });
    await this.delivered({ account: oak.id, on: "2027-04-07", lines: tuesday });
    await this.delivered({ account: oak.id, on: "2027-04-09", lines: thursday });
    await this.regular({ account: oak.id, everyWeeks: 1, firstOn: "2027-04-20", lines: tuesday });
    await this.regular({ account: oak.id, everyWeeks: 1, firstOn: "2027-04-22", lines: thursday });

    // A bookshop orders for the first time, and a gallery asks for its opening.
    const { app, world } = this.deps;
    await this.company({ email: "june@lakeshorebooks.example", name: "Lake Shore Books", kind: "shop" });
    const june = await world.personBy("june@lakeshorebooks.example");
    const house = await this.row({ coffee: "House Espresso" });
    if (june)
      await app.wholesaleOrders.place(june.id, "lake-shore-books", {
        lines: [{ rowId: house, bags: 1 }],
        total: cents(6293),
        words: "A small shelf of coffee beside the counter. We open at ten.",
      });
    await this.company({
      email: "rosa@westloopgallery.example",
      name: "West Loop Gallery",
      at: ["blue-door"],
    });
    const rosa = await world.personBy("rosa@westloopgallery.example");
    const { shopId } = await this.member("blue-door");
    if (rosa)
      await app.wholesaleOrders.askForEvent(rosa.id, "west-loop-gallery", {
        on: plainDate("2027-05-01"),
        people: 120,
        shopId,
        words: "Gallery opening, 6 to 10 pm. Drip urns, one medium roast and one decaf.",
      });
    await this.deps.settle();
    return { studio: slug, corner: corner.id, oak: oak.id };
  }
}
