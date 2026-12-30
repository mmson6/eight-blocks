import {
  askForInvite,
  getCoffee,
  getShopCoffee,
  getTeam,
  invitePerson,
  invitePersonAgain,
  listShopNotes,
  lookAtInvite,
  pauseShop,
  setReadyBags,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What ends by itself, without a tap of anybody, stands in "What happened" (roasters, rule 62): ready bags that are too old, a pause that is over, and
// an invite that nobody has opened. Today is Thursday, April 15, 2027.

const shop = "blue-door";
const params = { shop };
const ANA = "ana@bluedoorroasters.example";
const MIA = "mia@bluedoorroasters.example";
const SAM = "sam@example.com";

describe.skipIf(!adminUrl)("what ends by itself", () => {
  let stage: StageForTest;
  let ana: Browser;
  let mia: Browser;
  beforeEach(async () => {
    stage = await startStage();
    [ana, mia] = [await stage.team("ana"), await stage.team("mia")];
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const notes = async (b: Browser = ana) => {
    await stage.settle();
    return (await b.call(listShopNotes, { params })).notes.map((n) => [n.title, n.body]);
  };

  describe("ready bags that are too old", () => {
    const slug = "honduras-marcala";
    const ready = async (bags: number, roastedOn: string) =>
      stage.rows(sql`update product_variant v set ready_quantity = ${bags}, ready_roasted_on = ${roastedOn}
        from product p where p.id = v.product_id and p.slug = ${slug} and v.size_label = '12 oz'`);
    const coffee = async () => {
      const [row] = await stage.rows(sql`select id from product where slug = ${slug}`);
      return ana.call(getShopCoffee, { params: { ...params, id: String(row?.id) } });
    };
    const isForSale = async () =>
      (await stage.browser().call(getCoffee, { params: { shop, coffee: slug }, query: {} })).sizes.some(
        (s) => s.ready !== null,
      );

    it("leave the page at night, and the shop reads why", async () => {
      await ready(4, "2027-04-09");
      expect(await isForSale()).toBe(true);
      expect(JSON.stringify(await notes())).not.toContain("came off your page");
      // The seventh day is still a good one.
      await stage.given.clock({ to: "2027-04-16T10:00:00-05:00" });
      expect(await isForSale()).toBe(true);
      expect(JSON.stringify(await notes())).not.toContain("came off your page");
      await stage.given.clock({ to: "2027-04-17T10:00:00-05:00" });
      const said = await notes();
      expect(said).toContainEqual([
        "The ready bags of Honduras Marcala came off your page",
        "They are older than seven days.",
      ]);
      expect((await coffee()).sizes.map((s) => s.ready)).not.toContainEqual(expect.anything());
      // Once, and not every night.
      await stage.given.clock({ days: 1 });
      expect((await notes()).filter(([title]) => title?.includes("came off"))).toHaveLength(1);
    });

    it("do not make the new ones old: whoever adds bags in the meantime starts anew", async () => {
      await ready(4, "2027-04-07");
      const size = (await coffee()).sizes.find((s) => s.label.startsWith("12 oz"))?.id ?? "";
      expect(await isForSale()).toBe(false);
      // The page had shown four old ones, and three more came out of the roaster yesterday.
      const body = { size, bags: 7, saw: 4, roastedOn: "2027-04-14" };
      await ana.call(setReadyBags, { params, body });
      expect((await coffee()).sizes.find((s) => s.id === size)?.ready).toMatchObject({
        roastedOn: "2027-04-14",
      });
      expect(await isForSale()).toBe(true);
    });
  });

  it("a pause is over by itself: orders are on again, and somebody reads it", async () => {
    await ana.call(pauseShop, { params, body: { until: "2027-04-17", note: null } });
    expect(JSON.stringify(await notes())).not.toContain("Orders are on again");
    await stage.given.clock({ to: "2027-04-17T10:00:00-05:00" });
    expect(await notes()).toContainEqual(["Orders are on again", "The pause is over."]);
  });

  describe("an invite that nobody has opened in its week", () => {
    const linkIn = async (): Promise<string> => {
      const mail = (await stage.given.mails({ to: SAM })).find((m) => m.template === "team_invite");
      return decodeURIComponent(/\/join\/([^"\s]+)/.exec(mail?.html ?? "")?.[1] ?? "");
    };
    const invite = async () => {
      const { id } = await ana.call(invitePerson, { params, body: { email: SAM, role: "staff" } });
      await stage.settle();
      return { id, link: await linkIn() };
    };
    const look = (link: string) => stage.browser().call(lookAtInvite, { params: { link } });
    const again = (link: string) => stage.browser().ask(askForInvite, { params: { link }, body: {} });

    it("ends with a line for the owner, and for nobody else", async () => {
      await invite();
      await stage.given.clock({ days: 7, minutes: 1 });
      const line = [`The invite for ${SAM} has ended`, "Nobody opened it in its week."];
      expect(await notes()).toContainEqual(line);
      expect(await notes(mia)).not.toContainEqual(line);
      await stage.given.clock({ days: 1 });
      expect((await notes()).filter(([title]) => title === line[0])).toHaveLength(1);
    });

    it("one tap asks for a new one, and Ana hears it once a day", async () => {
      const { id, link } = await invite();
      expect(await look(link)).toMatchObject({ state: "open", mayAsk: false });
      expect((await again(link)).code).toBe("too_late");
      await stage.given.clock({ days: 7, minutes: 1 });
      expect(await look(link)).toMatchObject({ state: "ended", mayAsk: true });
      expect((await again(link)).status).toBe(200);
      expect((await again(link)).status).toBe(200);
      const asks = `${SAM} asks for a new invite`;
      expect((await notes()).filter(([title]) => title === asks)).toHaveLength(1);
      expect(JSON.stringify(await notes(mia))).not.toContain(asks);
      const mails = async (to: string) =>
        (await stage.given.mails({ to })).filter((m) => m.template === "invite_wanted");
      expect(await mails(ANA)).toMatchObject([{ subject: asks }]);
      expect((await mails(ANA))[0]?.text).toContain("The link ended on Apr 22");
      expect(await mails(MIA)).toEqual([]);

      // Ana sends a new one, and then the old link has nothing more to ask.
      expect((await ana.call(getTeam, { params })).invites).toMatchObject([{ id, email: SAM }]);
      await ana.call(invitePersonAgain, { params: { ...params, id } });
      expect(await look(link)).toMatchObject({ state: "ended", mayAsk: false });
      expect((await again(link)).code).toBe("too_late");
      await stage.settle();
      expect(await look(await linkIn())).toMatchObject({ state: "open" });
    });
  });
});
