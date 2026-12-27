import { withActor } from "@eightblocks/adapters";
import { home, listMistakes, whoAmI } from "@eightblocks/contracts";
import { type Line, openLine } from "@eightblocks/testing";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The database starts again, or the line to it breaks. It happens a few times a year, and nobody presses a button then.

describe.skipIf(!adminUrl)("the database is away", () => {
  let stage: StageForTest;
  let line: Line;
  beforeEach(async () => {
    line = openLine();
    stage = await startStage({}, undefined, await line.ready());
  });
  afterEach(async () => {
    line.mend();
    await stage.close();
    await line.close();
  });
  const status = async (url: string) => (await stage.browser().raw({ method: "GET", url })).statusCode;
  const look = () => stage.browser().ask(home, { query: {} });

  it("everybody hears that it is only a moment, and it goes on by itself", async () => {
    const dana = await stage.customer();
    expect((await look()).status).toBe(200);
    line.cut();
    const no = await look();
    expect([no.status, no.code]).toEqual([503, "closed_for_a_moment"]);
    // Whoever is signed in is asked for at a second door, which has its own connections.
    const me = await dana.browser.ask(whoAmI, {});
    expect([me.status, me.code]).toEqual([503, "closed_for_a_moment"]);
    expect(await status("/readyz")).toBe(503);
    // The process itself is well, so nobody starts it again for nothing.
    expect(await status("/healthz")).toBe(200);

    line.mend();
    expect((await look()).status).toBe(200);
    expect((await dana.browser.ask(whoAmI, {})).status).toBe(200);
    expect(await status("/readyz")).toBe(200);
    // It was no mistake of ours, and none is on the list.
    stage.problems.splice(0);
    expect((await (await stage.us()).call(listMistakes, {})).mistakes).toEqual([]);
  });

  it("a line that never answers is given up after five seconds", async () => {
    line.fallSilent();
    const begun = Date.now();
    expect((await look()).code).toBe("closed_for_a_moment");
    expect(Date.now() - begun).toBeLessThan(8000);
    expect(stage.problems.splice(0).length).toBeGreaterThan(0);
  });

  it("a cut in the middle of a change undoes it, and the program goes on", async () => {
    const half = withActor(stage.app.database, { kind: "system" }, async (trx) => {
      await trx.insertInto("trouble").values({ what: "half", at: stage.outside.clock.now() }).execute();
      line.cut();
      // Between two questions nobody is there to hear that the line broke.
      await new Promise((later) => setTimeout(later, 100));
      await sql`select 1`.execute(trx);
    });
    await expect(half).rejects.toThrow();
    line.mend();
    const left = await stage.world.db.selectFrom("trouble").select("what").execute();
    expect(left).toEqual([]);
    expect((await look()).status).toBe(200);
  });
});
