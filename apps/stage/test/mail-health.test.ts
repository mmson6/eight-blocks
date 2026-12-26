import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// One company carries all of our emails, the codes to sign in too. It stops whoever writes too much for their plan, or to too many
// addresses that do not exist (docs/JOBS_AND_MESSAGES.md, part 4).

const GUJI = "blue-door/ethiopia-guji-hambela";
const EIGHT_IN_THE_MORNING = (day: string) => `${day}T13:05:00Z`;

describe.skipIf(!adminUrl)("our emails", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(() => stage.close());

  const titles = async () => (await stage.given.alarms()).map((a) => a.title);
  const order = (email: string) => stage.given.order({ email, name: "Dana Kim", lines: [{ coffee: GUJI }] });

  it("wait when our plan is used up, without a try that counts, and go out soon after", async () => {
    stage.outside.mailbox.usedUpUntil = new Date("2027-04-16T00:02:00Z");
    await order("dana@example.com");
    await order("lee@example.com");
    expect(await stage.mailsTo("dana@example.com")).toEqual([]);
    const used = "Our plan at Resend is used up";
    expect((await titles()).filter((t) => t === used)).toHaveLength(1);
    for (let i = 0; i < 8; i++) await stage.given.clock({ minutes: 16 });
    // It is no silence, no mistake of ours, and nothing gets stuck, however long it takes.
    const all = await titles();
    expect(all.filter((t) => t === used)).toHaveLength(1);
    expect(all.filter((t) => t !== used)).toEqual([]);
    const waits = await stage.world.db
      .selectFrom("outbox")
      .select("attempts")
      .where("kind", "=", "email")
      .where("delivered_at", "is", null)
      .execute();
    expect(waits.length).toBeGreaterThan(0);
    expect(new Set(waits.map((x) => x.attempts))).toEqual(new Set([0]));

    // Somebody took the next plan.
    stage.outside.mailbox.usedUpUntil = null;
    await stage.given.clock({ minutes: 16 });
    expect(await stage.mailsTo("dana@example.com")).toContain("receipt");
    stage.problems.splice(0);
  });

  /** Roasteries from our list, each with an address from its website, at whose page somebody looked in April. */
  async function listed(many: number): Promise<void> {
    await sql`
      with new as (
        insert into listing (slug, name, market_id, region, contact_email)
        select 'listed-' || i, 'Listed ' || i, (select id from market limit 1), 'IL', 'listed-' || i || '@example.com'
        from generate_series(1, ${many}::int) i returning id, market_id)
      insert into listing_event (listing_id, market_id, kind, occurred_at)
      select id, market_id, 'view', '2027-04-20T15:00:00Z' from new`.execute(stage.world.db);
  }
  const reports = async () =>
    (await stage.given.mails({})).filter((m) => m.template === "how_many_looked").map((m) => m.to);

  it("to roasteries on our list go out a few each morning, each once", async () => {
    await listed(45);
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-01") });
    expect(await reports()).toHaveLength(20);
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-02") });
    expect(await reports()).toHaveLength(40);
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-03") });
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-04") });
    const all = await reports();
    expect(all).toHaveLength(45);
    expect(new Set(all).size).toBe(45);
  });

  it("stop going to the list when too many came back, and we hear it", async () => {
    await listed(45);
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-01") });
    const first = await reports();
    const gone = first.slice(0, 3);
    await stage.world.db
      .updateTable("message_sent")
      .set({ bounced_at: stage.outside.clock.now() })
      .where("recipient", "in", gone)
      .execute();
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-02") });
    expect(await reports()).toHaveLength(20);
    const alarm = (await stage.given.alarms()).find((a) => a.title === "Too many emails come back");
    expect(alarm).toMatchObject({ loud: true, text: expect.stringMatching(/^3 of \d+ in a week/) });

    // A week later it is better, and those three addresses get nothing any more.
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-09") });
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-10") });
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-05-11") });
    expect(await reports()).toHaveLength(45);
    await sql`
      insert into listing_event (listing_id, market_id, kind, occurred_at)
      select id, market_id, 'view', '2027-05-20T15:00:00Z' from listing
      where contact_email::text = any (${first.slice(0, 5)})`.execute(stage.world.db);
    await stage.given.clock({ to: EIGHT_IN_THE_MORNING("2027-06-01") });
    expect((await reports()).slice(0, 5).filter((to) => gone.includes(to))).toEqual([]);
    expect(await reports()).toHaveLength(47);
  });
});
