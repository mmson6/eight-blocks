import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The jobs of docs/JOBS_AND_MESSAGES.md, part 2, when one row of their list is broken. Nobody is there at four in the morning to take it
// out of the way. Today is Thursday, April 15, 2027, 9:12 am in Chicago.

describe.skipIf(!adminUrl)("a timed job with one broken row", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const job = async (name: string) =>
    stage.world.db
      .selectFrom("job")
      .select(["failures", "last_error"])
      .where("name", "=", name)
      .executeTakeFirstOrThrow();
  /** The mistakes that one of us finds on 10.30. */
  const noted = async (place: string) =>
    (
      await sql<{
        said: string;
        times: number;
      }>`select said, times from mistake where place = ${place}`.execute(stage.world.db)
    ).rows;
  const open = async () =>
    (
      await sql<{ id: string; shop: string }>`
        select r.id, s.slug as shop from roast r join roastery s on s.id = r.roastery_id
        where r.status = 'open' and r.cutoff_at <= ${stage.outside.clock.now()} order by s.slug`.execute(
        stage.world.db,
      )
    ).rows;

  it("closes all the other roasts, writes one mistake down, and comes again", async () => {
    // Everything that closes within a week, in one go: the server was down.
    const due = (
      await sql<{ id: string; shop: string }>`
        select r.id, s.slug as shop from roast r join roastery s on s.id = r.roastery_id
        where r.status = 'open' and r.cutoff_at <= '2027-04-22T14:00:00Z' order by r.cutoff_at`.execute(
        stage.world.db,
      )
    ).rows;
    expect(due.length).toBeGreaterThan(2);
    const [first] = due;
    const mend = await stage.world.breakRow("roast", first?.id ?? "");
    await stage.given.clock({ to: "2027-04-22T14:00:00Z" });
    expect(await open()).toEqual([first]);
    expect(await job("close_roasts")).toMatchObject({
      failures: 1,
      last_error: `1 of ${due.length} failed: This row is broken`,
    });
    expect(await noted("job close_roasts")).toEqual([
      { said: expect.stringContaining("This row is broken"), times: 1 },
    ]);
    expect(stage.problems.splice(0)).toEqual([expect.stringContaining("job close_roasts: ")]);

    await mend();
    await stage.given.clock({ minutes: 6 });
    expect(await open()).toEqual([]);
    expect(await job("close_roasts")).toMatchObject({ failures: 0, last_error: null });
  });
});
