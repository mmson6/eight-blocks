import {
  addStaff,
  changeStaff,
  flipSwitch,
  forgetStaffKey,
  getOurDay,
  getOurLog,
  getOurStaff,
  getSwitches,
  removeStaff,
  setBanner,
  setOldestApp,
  shopStatus,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Our own people and the log (Web 10.17), and the switches for a bad day (Web 10.22). Today is Thursday, April 15, 2027.

const JAMIE = "jamie@eightblocks.example";
const MIKE = "mike@eightblocks.example";
const GUJI = "blue-door/ethiopia-guji-hambela";

describe.skipIf(!adminUrl)("our own pages, the house", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const why = "The card company is down";
  const off = (key: "take_orders" | "send_payouts" | "send_messages" | "first_order_discount") => ({
    params: { key },
    body: { on: false, because: why },
  });
  const on = (key: "take_orders" | "send_payouts" | "send_messages" | "first_order_discount") => ({
    params: { key },
    body: { on: true, because: null },
  });

  describe("staff", () => {
    it("comes, changes and goes, and one who may do everything always stays", async () => {
      const mike = await stage.us();
      const body = { email: "Lena@EightBlocks.example", name: "Lena Ode", can: "answer_customers" as const };
      await mike.call(addStaff, { body });
      expect((await mike.ask(addStaff, { body })).details.why).toBe("one_of_us");
      const people = await mike.call(getOurStaff, {});
      expect(people.me).toBe(MIKE);
      expect(people.staff.map((p) => [p.email, p.can, p.passkeySince !== null])).toEqual([
        [MIKE, "everything", true],
        [JAMIE, "answer_customers", true],
        ["lena@eightblocks.example", "answer_customers", false],
      ]);
      const params = { email: "lena@eightblocks.example" };
      await mike.call(changeStaff, { params, body: { name: "Lena Ode", can: "everything" } });
      await mike.call(removeStaff, { params });
      expect((await mike.ask(removeStaff, { params })).status).toBe(404);
      // She has a key as a customer meanwhile. It does not open our pages, and her device makes no second one beside it. So it goes.
      const { person } = await stage.given.signedIn({ email: params.email, name: "Lena Ode" });
      await stage.rows(sql`insert into auth_passkey (id, user_id, name, public_key, credential_id, counter, device_type, backed_up)
        values ('lenas-key', ${person.id}, 'Her phone', 'key', 'credential', 0, 'singleDevice', false)`);
      await mike.call(addStaff, { body });
      expect(await stage.rows(sql`select 1 from auth_passkey where id = 'lenas-key'`)).toEqual([]);
      await mike.call(removeStaff, { params });
      expect((await mike.ask(removeStaff, { params: { email: MIKE } })).details.why).toBe("the_last_one");
      const me = { params: { email: MIKE }, body: { name: "Mike", can: "answer_customers" as const } };
      expect((await mike.ask(changeStaff, me)).details.why).toBe("the_last_one");
    });

    it("whose device is lost has no way in until a new key", async () => {
      const [mike, jamie] = [await stage.us(), await stage.us("jamie")];
      expect((await jamie.ask(forgetStaffKey, { params: { email: MIKE } })).status).toBe(403);
      expect((await mike.ask(forgetStaffKey, { params: { email: MIKE } })).details.why).toBe("yourself");
      await mike.call(forgetStaffKey, { params: { email: JAMIE } });
      // Whoever is not one of us does not even learn that there is a page.
      expect((await jamie.ask(getOurDay, {})).status).toBe(404);
    });

    it("leaves every change in the log, with the name of what it was about", async () => {
      const mike = await stage.us();
      await mike.call(addStaff, { body: { email: "lena@x.example", name: "Lena Ode", can: "everything" } });
      await mike.call(flipSwitch, off("send_payouts"));
      const jamie = await stage.us("jamie");
      const { lines, next, today } = await jamie.call(getOurLog, { query: {} });
      expect([today, next]).toEqual(["2027-04-15", null]);
      expect(lines.map((l) => [l.by, l.what, l.about.kind, l.about.name, l.because])).toEqual([
        ["Mike Son", "switch", "switch", null, why],
        ["Mike Son", "staff_added", "staff", "Lena Ode", null],
      ]);
      expect((await jamie.call(getOurLog, { query: { by: JAMIE } })).lines).toEqual([]);
      await stage.world.run(sql`
        insert into audit_log (actor, action, target_kind, target_id, after)
        select ${MIKE}, 'contacted', 'listing', 'halsted-street-coffee', '{}' from generate_series(1, 60)`);
      const first = await jamie.call(getOurLog, { query: {} });
      expect([first.lines.length, first.lines[0]?.about.name]).toEqual([40, "Halsted Street Coffee"]);
      const second = await jamie.call(getOurLog, { query: { before: first.next ?? "" } });
      expect([second.lines.length, second.next]).toEqual([22, null]);
    });
  });

  describe("switches", () => {
    it("stop new orders at once, and say who did it and why", async () => {
      const mike = await stage.us();
      const visitor = stage.browser();
      expect((await visitor.call(shopStatus, {})).checkoutClosed).toBe(false);
      await mike.call(flipSwitch, off("take_orders"));
      expect((await visitor.call(shopStatus, {})).checkoutClosed).toBe(true);
      await expect(
        stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] }),
      ).rejects.toMatchObject({ code: "closed_for_a_moment" });
      const orders = (await mike.call(getSwitches, {})).switches.find((s) => s.key === "take_orders");
      expect(orders).toMatchObject({ isOn: false, off: { by: "Mike Son", because: why } });
      expect((await (await stage.us("jamie")).ask(flipSwitch, on("take_orders"))).status).toBe(403);
      await mike.call(flipSwitch, on("take_orders"));
      await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
      // Off without a reason: whoever finds it tomorrow would not know why.
      const silent = await mike.ask(flipSwitch, {
        params: { key: "take_orders" },
        body: { on: false, because: " " },
      });
      expect(silent.details.field).toBe("because");
    });

    it("keep the emails until they are on again, but never a code to sign in", async () => {
      const mike = await stage.us();
      await mike.call(flipSwitch, off("send_messages"));
      await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
      expect(await stage.given.mails({ to: "dana@example.com" })).toEqual([]);
      expect((await mike.call(getSwitches, {})).emailsWait).toBeGreaterThan(0);
      expect((await mike.call(getOurDay, {})).running.emails.works).toBe("off");
      const auth = await stage
        .browser()
        .auth("/email-otp/send-verification-otp", { email: "dana@example.com", type: "sign-in" });
      expect(auth.status).toBe(200);
      expect((await stage.given.mails({ to: "dana@example.com" })).map((m) => m.template)).toEqual([
        "sign_in_code",
      ]);
      // An hour later nobody rings an alarm about emails that wait, because one of us wanted it so.
      await stage.given.clock({ minutes: 60 });
      expect((await stage.given.alarms()).filter((a) => /Emails wait/.test(a.title))).toEqual([]);
      await (await stage.us()).call(flipSwitch, on("send_messages"));
      await stage.settle();
      expect((await stage.given.mails({ to: "dana@example.com" })).map((m) => m.template)).toContain(
        "receipt",
      );
    });

    it("let the payouts go on only when the books are explained", async () => {
      const mike = await stage.us();
      await stage.world.run(sql`
        insert into stripe_day (day, lines, fees_cents, to_bank_cents, differences, checked_at)
        values ('2027-04-13', 1, 0, 0, '[{"what":"refund","ref":"re_1","theirs":-500,"ours":null}]', now())`);
      await stage.world.run(sql`
        update switch set enabled = false, changed_by = 'the books' where key = 'send_payouts'`);
      expect(await mike.call(getSwitches, {})).toMatchObject({ booksDiffer: 1 });
      expect((await mike.ask(flipSwitch, on("send_payouts"))).details.why).toBe("books");
      await stage.world.run(sql`update stripe_day set settled_at = now(), settled_by = 'x', note = 'x'`);
      await mike.call(flipSwitch, on("send_payouts"));
    });

    it("put one line on every page, and name the oldest app", async () => {
      const mike = await stage.us();
      const words = "Pickups at Blue Door are delayed today";
      await mike.call(setBanner, { body: { words } });
      expect((await stage.browser().call(shopStatus, {})).banner).toBe(words);
      await mike.call(setBanner, { body: { words: null } });
      expect((await stage.browser().call(shopStatus, {})).banner).toBeNull();
      expect((await mike.ask(setOldestApp, { body: { version: "newest" } })).details.field).toBe("version");
      await mike.call(setOldestApp, { body: { version: "1.4" } });
      expect((await stage.browser().call(shopStatus, {})).oldestApp).toBe("1.4");
      await mike.call(flipSwitch, off("first_order_discount"));
      const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
      const order = await stage.world.db
        .selectFrom("orders")
        .select("discount_cents")
        .where("number", "=", number)
        .executeTakeFirstOrThrow();
      expect(order.discount_cents).toBe(0);
    });
  });
});
