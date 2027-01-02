import {
  acceptCompanyInvite,
  addWholesaleCoffee,
  answerBusinessAccount,
  answerWholesaleOrder,
  askForEvent,
  askForSample,
  beginBusinessRegular,
  callOffWholesaleOrder,
  cancelBusinessOrder,
  changeBusinessAccount,
  changeBusinessOrder,
  changeBusinessRegular,
  changeCompany,
  closeBusinessAccount,
  getBusinessAccount,
  getBusinessBill,
  getBusinessOrder,
  getCompany,
  getOrderSheet,
  getToday,
  getWholesaleOrder,
  getWholesalePrices,
  getWholesaleWeek,
  inviteColleague,
  listBusinessAccounts,
  listBusinessBills,
  listBusinessRegulars,
  listSuppliers,
  listWholesaleBills,
  payBusinessBill,
  placeBusinessOrder,
  priceSheet,
  removeColleague,
  removeWholesaleCoffee,
  saidBillSent,
  saveWholesalePrices,
  setBusinessRegular,
  setWholesaleBill,
  suggestForEvent,
  takeOffWholesale,
  typeWholesaleOrder,
  wholesaleNotOut,
  wholesaleWentOut,
} from "@eightblocks/contracts";
import { businessOrderIsToGo, isOwed } from "@eightblocks/core";
import type { AtWork, Crowd } from "./crowd";
import type { Browser, StageForTest } from "./harness";

// Cafés and offices in the crowd of `busy.test.ts`: they order 5 lb bags, change their minds, and pay invoices. Two of one office press
// at the same moment. The roasters send out, take it back, take something off, and call off.

interface Buyer {
  readonly company: string;
  readonly people: readonly Browser[];
  /** They pay from a bank account, and that takes some days. */
  readonly bank: boolean;
}

const USUAL: Readonly<Record<string, string>> = {
  "blue-door": "House Espresso",
  "cedar-and-sons": "Peru San Ignacio",
};

export async function gatherCafes(
  stage: StageForTest,
  { dice, ask, isFine, note }: Pick<Crowd, "dice" | "ask" | "isFine" | "note">,
) {
  const signIn = async (email: string): Promise<Browser> =>
    stage.browser().signIn((await stage.given.signedIn({ email })).person);

  // ---- Who is there ---------------------------------------------------------------------------------------------------

  await stage.given.suppliers();
  const buyers: Buyer[] = [];
  const colleague = async (first: Browser, company: string, email: string): Promise<Browser> => {
    await first.call(inviteColleague, { params: { company }, body: { email } });
    const letter = (await stage.given.mails({ to: email })).find((m) => m.template === "business_invite");
    const token = /\/business\/join\/([^\s"<)]+)/.exec(letter?.text ?? "")?.[1] ?? "";
    const browser = await signIn(email);
    await browser.call(acceptCompanyInvite, { params: { token }, body: {} });
    return browser;
  };
  const offices = [
    { name: "Fullerton Studio", at: ["blue-door", "cedar-and-sons"], bank: false },
    { name: "Lincoln Law", at: ["blue-door", "cedar-and-sons"], bank: true },
    // Nobody knows them yet. They have to ask.
    { name: "Damen Dental", at: [], bank: false },
  ];
  for (const [n, o] of offices.entries()) {
    const email = `boss${n}@office.example`;
    const { slug } = await stage.given.company({
      email,
      name: o.name,
      at: o.at,
      street: `${2300 + n} N Damen Ave`,
    });
    const boss = await signIn(email);
    const second = await colleague(boss, slug, `second${n}@office.example`);
    // Something has gone out this month, so there is an invoice from the first hour on.
    for (const shop of o.at) {
      const account = await stage.given.accountOf({ company: slug, shop });
      for (const on of ["2027-04-08", "2027-04-13"])
        await stage.given.delivered({ account, shop, on, lines: { [USUAL[shop] ?? ""]: 1 + dice.upTo(3) } });
    }
    buyers.push({ company: slug, people: [boss, second], bank: o.bank });
  }
  // The own café of a roaster pays the roaster, thirty days after each delivery.
  const EMAIL = "orders@cornertable.example";
  const { id } = await stage.given.ownAccount({
    name: "Corner Table Cafe",
    email: EMAIL,
    certificateFrom: "2026-08-01",
  });
  await stage.given.delivered({ account: id, on: "2027-04-09", lines: { "House Espresso": 2 } });
  const first = (await stage.given.mails({ to: EMAIL })).find((m) => m.template === "business_invite");
  const cafe = await signIn(EMAIL);
  const joined = await cafe.call(acceptCompanyInvite, {
    params: { token: /\/business\/join\/([^\s"<)]+)/.exec(first?.text ?? "")?.[1] ?? "" },
    body: {},
  });
  buyers.push({ company: joined.slug, people: [cafe], bank: false });

  // ---- A café or an office --------------------------------------------------------------------------------------------

  async function order(b: Buyer, browser: Browser): Promise<void> {
    const params = { company: b.company };
    const sheet = await ask(browser, getOrderSheet, { params });
    if (!isFine(sheet)) return;
    const wanted = dice.some(
      sheet.body.coffees.filter((c) => c.roasts.length > 0),
      1 + dice.upTo(3),
    );
    if (wanted.length === 0) return;
    const lines = wanted.map((c) => ({ rowId: c.rowId, bags: 1 + dice.upTo(4) }));
    const priced = await ask(browser, priceSheet, { params, body: { lines } });
    if (!isFine(priced)) return;
    await ask(browser, placeBusinessOrder, { params, body: { lines, totalCents: priced.body.totalCents } });
  }

  async function thinkAgain(b: Buyer, browser: Browser): Promise<void> {
    const sheet = await ask(browser, getOrderSheet, { params: { company: b.company } });
    const one = isFine(sheet) ? dice.one(sheet.body.running) : undefined;
    if (!one) return;
    const params = { company: b.company, number: one.number };
    const page = await ask(browser, getBusinessOrder, { params });
    if (!isFine(page)) return;
    const row = dice.one(page.body.list);
    if (page.body.mayChange && row && dice.chance(0.6))
      await ask(browser, changeBusinessOrder, {
        params,
        body: { lines: [{ rowId: row.rowId, bags: 1 + dice.upTo(5) }] },
      });
    else if (page.body.mayCancel) await ask(browser, cancelBusinessOrder, { params });
  }

  async function regular(b: Buyer, browser: Browser): Promise<void> {
    const params = { company: b.company };
    const page = await ask(browser, listBusinessRegulars, { params });
    if (!isFine(page)) return;
    const mine = dice.one(page.body.regular);
    const roaster = dice.one(page.body.roasters);
    const coffee = dice.one(roaster?.coffees.filter((c) => c.roasts.length > 0) ?? []);
    const firstOn = coffee?.roasts.at(-1)?.on;
    if (page.body.regular.length < 2 && roaster && coffee && firstOn && dice.chance(0.5)) {
      await ask(browser, beginBusinessRegular, {
        params,
        body: {
          shopId: roaster.shop.id,
          lines: [{ rowId: coffee.rowId, bags: 1 + dice.upTo(3) }],
          everyWeeks: dice.of(1 as const, 2 as const, 4 as const),
          firstOn,
        },
      });
      return;
    }
    if (!mine) return;
    const at = { ...params, id: mine.id };
    const same = page.body.roasters.find((r) => r.shop.id === mine.shop.id)?.coffees ?? [];
    const other = dice.one(same.filter((c) => c.roasts.length > 0));
    const on = other?.roasts.at(-1)?.on;
    if (["paused", "coffee_is_over"].includes(mine.state.is))
      await ask(browser, setBusinessRegular, { params: at, body: { to: "go_on" } });
    else if (other && on && dice.chance(0.4))
      await ask(browser, changeBusinessRegular, {
        params: at,
        body: { lines: [{ rowId: other.rowId, bags: 1 + dice.upTo(3) }], everyWeeks: 1, firstOn: on },
      });
    else
      await ask(browser, setBusinessRegular, {
        params: at,
        body: dice.chance(0.6) ? { to: "pause", until: null } : { to: "stop" },
      });
  }

  async function payBills(b: Buyer): Promise<void> {
    const params = { company: b.company };
    let [boss, second] = b.people;
    if (!boss) return;
    let list = await ask(boss, listBusinessBills, { params });
    if (!isFine(list) && second) {
      [boss, second] = [second, undefined];
      list = await ask(boss, listBusinessBills, { params });
    }
    if (!isFine(list)) return;
    const first = boss;
    for (const bill of list.body.bills.filter((x) => isOwed(x.state))) {
      if (!dice.chance(0.25)) continue;
      const at = { ...params, number: bill.number };
      const page = await ask(first, getBusinessBill, { params: at });
      if (!isFine(page) || page.body.totalCents === 0) continue;
      if (!page.body.payHere) {
        if (["due", "late"].includes(page.body.state.is)) await ask(first, saidBillSent, { params: at });
        continue;
      }
      const { totalCents } = page.body;
      const press = async (browser: Browser, cardToken: string) => {
        const answer = await ask(browser, payBusinessBill, { params: at, body: { cardToken, totalCents } });
        if (isFine(answer)) note(`  the invoice is ${answer.body.status}`);
      };
      const n = String(dice.upTo(1_000_000)).padStart(6, "0");
      const token = b.bank
        ? `bank_${n}`
        : dice.of(`card_4242424242${n}`, "card_4000002500003155", "card_4000000000009995");
      await Promise.all([
        press(first, token),
        ...(second && dice.chance(0.4) ? [press(second, `card_5555555555${n}`)] : []),
      ]);
    }
  }

  async function somethingElse(b: Buyer, browser: Browser): Promise<void> {
    const params = { company: b.company };
    const list = await ask(browser, listSuppliers, { params });
    if (!isFine(list)) return;
    const roaster = dice.one(list.body.roasters.filter((r) => r.samples && r.coffees.length > 0));
    const coffee = dice.one(roaster?.coffees ?? []);
    if (roaster && coffee && dice.chance(0.4)) {
      await ask(browser, askForSample, { params, body: { shopId: roaster.shop.id, rowId: coffee.rowId } });
      return;
    }
    const people = 40 + dice.upTo(200);
    const look = await ask(browser, suggestForEvent, { params, query: { people } });
    if (!isFine(look) || !look.body.askFrom || !look.body.shopId) return;
    const on = new Date(new Date(`${look.body.today}T12:00:00Z`).getTime() + 18 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const { shopId } = look.body;
    const again = await ask(browser, suggestForEvent, { params, query: { people, on, shopId } });
    if (isFine(again) && again.body.plan && !again.body.plan.isLate)
      await ask(browser, askForEvent, { params, body: { on, people, shopId, words: "" } });
  }

  async function buyer(b: Buyer): Promise<void> {
    const browser = dice.one(b.people);
    if (!browser) return;
    if (dice.chance(0.35)) await order(b, browser);
    if (dice.chance(0.35)) await thinkAgain(b, browser);
    if (dice.chance(0.15)) await regular(b, browser);
    if (dice.chance(0.05)) await somethingElse(b, browser);
    if (dice.chance(0.04)) await theirBusiness(b, browser);
    await payBills(b);
  }

  // ---- A roaster ------------------------------------------------------------------------------------------------------

  /** What Today shows: also what should have left long ago. */
  async function sendOut({ shop, browser }: AtWork): Promise<void> {
    const today = await ask(browser, getToday, { params: { shop } });
    const due = isFine(today) ? today.body.forBusinesses : [];
    if (due.length === 0) return;
    await ask(browser, wholesaleWentOut, {
      params: { shop },
      body: { numbers: dice.some(due, 1 + dice.upTo(due.length)).map((o) => o.number) },
    });
  }

  async function atTheDesk({ shop, browser, isOwner }: AtWork): Promise<void> {
    const week = await ask(browser, getWholesaleWeek, { params: { shop }, query: {} });
    if (!isFine(week)) return;
    const asked = dice.one(week.body.asks);
    if (asked && isOwner) {
      await ask(browser, answerWholesaleOrder, {
        params: { shop, number: asked.number },
        body: { yes: dice.chance(0.8) },
      });
      return;
    }
    const one = dice.one(week.body.orders);
    if (!one) return;
    const params = { shop, number: one.number };
    const page = await ask(browser, getWholesaleOrder, { params });
    if (!isFine(page)) return;
    const o = page.body;
    const { state } = o;
    if (state.is === "went_out" && state.undoUntil && dice.chance(0.4))
      await ask(browser, wholesaleNotOut, { params });
    else if (state.is === "went_out" && isOwner && dice.chance(0.3)) {
      const left = o.coffeeCents - o.credits.reduce((n, c) => n + c.coffeeCents, 0);
      if (left > 0)
        await ask(browser, takeOffWholesale, {
          params,
          body: { coffeeCents: dice.chance(0.2) ? left : 1 + dice.upTo(left), words: "A bag was torn." },
        });
    } else if (businessOrderIsToGo(state) && isOwner && dice.chance(0.05))
      await ask(browser, callOffWholesaleOrder, { params, body: { words: "Our grinder is broken." } });
  }

  async function owner({ shop, browser }: AtWork): Promise<void> {
    const accounts = await ask(browser, listBusinessAccounts, { params: { shop } });
    if (isFine(accounts))
      for (const a of accounts.body.accounts.filter((x) => x.state.is === "asked"))
        await ask(browser, answerBusinessAccount, {
          params: { shop, id: a.id },
          body: { say: "yes", pays: "here", payDays: null },
        });
    const bills = await ask(browser, listWholesaleBills, { params: { shop } });
    if (!isFine(bills)) return;
    const mine = dice.one(bills.body.bills.filter((x) => !x.payHere));
    if (!mine) return;
    const what =
      mine.state.is === "on_its_way"
        ? dice.of("arrived" as const, "arrived" as const, "not_arrived" as const)
        : mine.mayRemind
          ? ("remind" as const)
          : ["due", "late"].includes(mine.state.is)
            ? ("arrived" as const)
            : null;
    if (what) await ask(browser, setWholesaleBill, { params: { shop, number: mine.number }, body: { what } });
  }

  /** Another price, a coffee more or less on the list, an order by phone, another way to pay, or an account that is closed for a while. */
  async function arrange({ shop, browser }: AtWork): Promise<void> {
    const params = { shop };
    const page = await ask(browser, getWholesalePrices, { params });
    if (!isFine(page) || !page.body.offer) return;
    const { rows, accounts, more } = page.body;
    const row = dice.one(rows);
    const account = dice.one(accounts);
    const other = dice.one(more);
    const cents = 5000 + 250 * dice.upTo(12);
    await dice.of<() => Promise<unknown>>(
      async () =>
        row &&
        ask(browser, saveWholesalePrices, {
          params,
          body: {
            prices: [
              { rowId: row.id, accountId: null, priceCents: cents },
              ...(account
                ? [{ rowId: row.id, accountId: account.id, priceCents: dice.of(null, cents - 500) }]
                : []),
            ],
          },
        }),
      async () =>
        other &&
        ask(browser, addWholesaleCoffee, {
          params,
          body: { what: "coffee", coffeeId: other.id, priceCents: cents },
        }),
      async () =>
        row && rows.length > 1 && ask(browser, removeWholesaleCoffee, { params: { ...params, id: row.id } }),
      async () =>
        row &&
        account &&
        ask(browser, typeWholesaleOrder, {
          params: { ...params, id: account.id },
          body: { lines: [{ rowId: row.id, bags: 1 + dice.upTo(3) }] },
        }),
      async () => {
        if (!account) return;
        const at = { params: { ...params, id: account.id } };
        const seen = await ask(browser, getBusinessAccount, at);
        if (!isFine(seen)) return;
        const { broughtBy, certificate, note: words } = seen.body;
        await ask(browser, changeBusinessAccount, {
          ...at,
          body: {
            ...(broughtBy === "eightblocks"
              ? { pays: "here" as const, payDays: null }
              : dice.of(
                  { pays: "here" as const, payDays: null },
                  { pays: "month" as const, payDays: null },
                  { pays: "delivery" as const, payDays: 14 },
                )),
            certificateFrom: dice.of(null, certificate.from, "2027-01-04"),
            note: words,
          },
        });
      },
      async () => {
        if (!account || !dice.chance(0.4)) return;
        const at = { params: { ...params, id: account.id } };
        const closed = await ask(browser, closeBusinessAccount, { ...at, body: { to: "closed" } });
        if (isFine(closed) && dice.chance(0.8))
          await ask(browser, closeBusinessAccount, { ...at, body: { to: "open" } });
      },
    )();
  }

  /** They have moved, or somebody does not work there anymore. */
  async function theirBusiness(b: Buyer, browser: Browser): Promise<void> {
    const params = { company: b.company };
    const page = await ask(browser, getCompany, { params });
    if (!isFine(page)) return;
    const { details, people } = page.body;
    const other = people.find((x) => !x.isYou);
    if (other && dice.chance(0.2)) {
      await ask(browser, removeColleague, { params: { ...params, id: other.id }, query: { what: "person" } });
      return;
    }
    await ask(browser, changeCompany, {
      params,
      body: {
        ...details,
        grind: dice.of("whole_bean", "drip"),
        address: { ...details.address, street: `${2400 + dice.upTo(90)} N Damen Ave` },
        overruled: true,
      },
    });
  }

  return {
    buyers: () => buyers.map((b) => () => buyer(b)),
    async roaster(w: AtWork): Promise<void> {
      if (dice.chance(0.8)) await sendOut(w);
      await atTheDesk(w);
      if (dice.chance(0.4)) await atTheDesk(w);
      if (w.isOwner && dice.chance(0.3)) await owner(w);
      if (w.isOwner && dice.chance(0.15)) await arrange(w);
    },
    sendOut,
    /** What is left to pay. */
    async pay(): Promise<void> {
      for (const b of buyers) await payBills(b);
    },
    /** Nobody orders anymore. */
    async leave(): Promise<void> {
      // Somebody of them may not work there anymore.
      for (const { company, people } of buyers)
        for (const browser of people) {
          const page = await ask(browser, listBusinessRegulars, { params: { company } });
          if (!isFine(page)) continue;
          for (const r of page.body.regular)
            await ask(browser, setBusinessRegular, { params: { company, id: r.id }, body: { to: "stop" } });
        }
    },
  };
}
