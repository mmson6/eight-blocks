import {
  getRegularOrder,
  joinCustomers,
  listCards,
  listRegularOrders,
  openCardFields,
  pay,
  startCheckout,
  whoAmI,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Somebody has two accounts, and one of us makes one of them (Web 10.20, docs/FLOWS.md). What came with the account that goes: regular
// orders, money that a bank has set aside, and cards at the payment company. Today is Thursday, April 15, 2027, 9:12 am.

const PINK = "colombia-pink-bourbon";
const TARRAZU = "costa-rica-tarrazu";
/** Eight in the morning of the day before orders close. */
const TELL = "2027-04-28T13:01:00Z";

describe.skipIf(!adminUrl)("two accounts of one person", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const begin = async (b: Browser, coffee: string, card: string): Promise<string> => {
    const v = await stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .select(["v.id", "p.roastery_id as shop"])
      .where("p.slug", "=", coffee)
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
    await b.call(openCardFields, { query: { kept: "1" } });
    const { checkoutId, bag } = await b.call(startCheckout, {
      body: {
        lines: [{ variantId: v.id, grind: "drip", quantity: 1, from: "roast", saw: null }],
        shops: [{ roasteryId: v.shop, get: "pickup" }],
        name: "Dana Kim",
        address: null,
        everyWeeks: 2,
      },
    });
    await b.call(pay, {
      params: { id: checkoutId },
      body: { cardToken: `card_${card}`, totalCents: bag.totalCents },
    });
    await stage.settle();
    const { regular } = await b.call(listRegularOrders, {});
    return regular.find((r) => r.coffee.slug === coffee)?.id ?? "";
  };
  const join = async (stays: string, goes: string) =>
    (await stage.us()).ask(joinCustomers, {
      params: { id: (await stage.world.personBy(stays))?.id ?? "" },
      body: { email: goes, because: "The same person, two emails" },
    });
  const held = () => stage.outside.payments.setAsideNow;

  it("lets go what a bank has set aside, and the regular order waits for a card of the account that stays", async () => {
    const [dana, old] = [await stage.customer(), await stage.customer()];
    await begin(dana.browser, TARRAZU, "4242424242426411");
    const id = await begin(old.browser, PINK, "4242424242424242");
    await stage.given.clock({ to: TELL });
    expect(held()).toHaveLength(2);

    expect((await join(dana.email, old.email)).status).toBe(200);
    await stage.settle();
    expect(held()).toHaveLength(1);
    expect((await old.browser.call(whoAmI, {})).me).toBeNull();
    expect(await dana.browser.call(getRegularOrder, { params: { id } })).toMatchObject({
      coffee: { slug: PINK },
      state: "paused",
      paused: { because: "card" },
    });
    expect(await stage.mailsTo(dana.email)).toContain("regular_waits");
    expect(await stage.mailsTo(old.email)).not.toContain("regular_waits");
    // Its cards lay with the number that nobody has any more.
    expect(stage.outside.savedCards.count).toBe(1);
    expect((await dana.browser.call(listCards, {})).cards.map((c) => c.last4)).toEqual(["6411"]);
  });

  it("keeps the cards and goes on when the account that stays had none", async () => {
    const [dana, old] = [await stage.customer(), await stage.customer()];
    const id = await begin(old.browser, PINK, "4242424242424242");
    expect((await join(dana.email, old.email)).status).toBe(200);
    await stage.settle();
    expect(await dana.browser.call(getRegularOrder, { params: { id } })).toMatchObject({ state: "active" });
    expect((await dana.browser.call(listCards, {})).cards.map((c) => c.last4)).toEqual(["4242"]);
    await stage.given.clock({ to: TELL });
    expect(held()).toHaveLength(1);
  });

  it("ends the second one of the same coffee, and says so", async () => {
    const [dana, old] = [await stage.customer(), await stage.customer()];
    const stays = await begin(dana.browser, PINK, "4242424242426411");
    await begin(old.browser, PINK, "4242424242424242");
    await stage.given.clock({ to: TELL });
    expect((await join(dana.email, old.email)).status).toBe(200);
    await stage.settle();
    const { regular } = await dana.browser.call(listRegularOrders, {});
    expect(regular.map((r) => r.id)).toEqual([stays]);
    expect(held()).toHaveLength(1);
    expect(await stage.mailsTo(dana.email)).toContain("regular_stopped");
  });
});
