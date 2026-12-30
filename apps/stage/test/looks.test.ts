import { changeCoffee, getCoffee, getShopCoffee, listCoffees, listShopCoffees } from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// How a coffee stands in the app: on a field of its color, with its bag alone on it (docs/decisions/0030).

const shop = "blue-door";
const guji = { shop, coffee: "ethiopia-guji-hambela" };

describe.skipIf(!adminUrl)("how a coffee looks", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(() => stage.close());

  it("has the color of what it tastes of, and its bag without a background", async () => {
    const page = await stage.browser().call(getCoffee, { params: guji, query: {} });
    expect(page.look).toEqual({
      color: "peach",
      bag: "http://localhost:3000/files/demo/cut/guji.webp",
    });
    const { coffees } = await stage.browser().call(listCoffees, { query: { market: "chicago", count: 60 } });
    const colorOf = (slug: string) => coffees.find((c) => c.slug === slug)?.look.color;
    expect(colorOf("colombia-pink-bourbon")).toBe("raspberry");
    expect(colorOf("kenya-nyeri-aa")).toBe("currant");
    expect(colorOf("decaf-peru-cajamarca")).toBe("sage");
  });

  it("the shop can give it another color, and take that back", async () => {
    const ana = await stage.team("ana");
    const { coffees } = await ana.call(listShopCoffees, { params: { shop } });
    const id = coffees.find((c) => c.name === "Ethiopia Guji Hambela")?.id ?? "";
    await ana.call(changeCoffee, { params: { shop, id }, body: { color: "blossom" } });
    const look = async () => (await stage.browser().call(getCoffee, { params: guji, query: {} })).look.color;
    expect(await look()).toBe("blossom");
    const coffee = await ana.call(getShopCoffee, { params: { shop, id } });
    expect([coffee.color, coffee.colorByTaste]).toEqual(["blossom", "peach"]);
    await ana.call(changeCoffee, { params: { shop, id }, body: { color: null } });
    expect(await look()).toBe("peach");
  });

  it("a new picture is cut out within a minute, once, and one that cannot be stays as it is", async () => {
    const { db } = stage.world;
    const { files, pictures } = stage.outside;
    const asked: string[] = [];
    const cutOut = pictures.cutOut;
    pictures.cutOut = async (bytes) => {
      asked.push(new TextDecoder().decode(bytes));
      return asked.at(-1) === "a bag" ? new Uint8Array([1, 2, 3]) : null;
    };
    await db
      .updateTable("product_photo")
      .set({ cut_key: null, cut_tried: false, file_key: "coffees/new.jpg" })
      .where("file_key", "=", "demo/guji.jpg")
      .execute();
    await db
      .updateTable("product_photo")
      .set({ cut_key: null, cut_tried: false, file_key: "coffees/street.jpg" })
      .where("file_key", "=", "demo/pink.jpg")
      .execute();
    await files.put({ key: "coffees/new.jpg", bytes: new TextEncoder().encode("a bag"), type: "image/jpeg" });
    await files.put({
      key: "coffees/street.jpg",
      bytes: new TextEncoder().encode("a street"),
      type: "image/jpeg",
    });
    // The shop reads whether the bag was found. Before anybody has tried, there is nothing to say.
    const found = async (who: "ana" | "theo", at: string) => {
      const person = await stage.team(who);
      const { coffees } = await person.call(listShopCoffees, { params: { shop: at } });
      const all = await Promise.all(
        coffees.map(({ id }) => person.call(getShopCoffee, { params: { shop: at, id } })),
      );
      return all
        .flatMap((c) => c.photos)
        .filter((p) => /new|street/.test(p.url))
        .map((p) => p.bagFound);
    };
    const both = async () => [await found("ana", shop), await found("theo", "cedar-and-sons")];
    expect(await both()).toEqual([[null], [null]]);
    await stage.settle();
    expect(asked.sort()).toEqual(["a bag", "a street"]);
    expect(await both()).toEqual([[true], [false]]);
    const bag = async (params: { shop: string; coffee: string }) =>
      (await stage.browser().call(getCoffee, { params, query: {} })).look.bag;
    expect(await bag(guji)).toBe("http://localhost:3000/files/coffees/new-bag.webp");
    expect(await bag({ shop: "cedar-and-sons", coffee: "colombia-pink-bourbon" })).toBeNull();
    stage.outside.clock.set(new Date(stage.outside.clock.now().getTime() + 120_000));
    await stage.settle();
    expect(asked).toHaveLength(2);
    pictures.cutOut = cutOut;
  });
});
