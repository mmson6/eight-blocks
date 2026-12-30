import { afterAll, expect, test } from "@jest/globals";
import { all, close, place, start, stop, wrong } from "./app";
import { openWorld } from "./world";

// A link has started the app, from an email or from a message (app/+native-intent.ts).

const firstPage = (link: string): string => {
  const { redirectSystemPath } = require("../../app/+native-intent");
  return redirectSystemPath({ path: `https://eightblocks.market${link}`, initial: true });
};
afterAll(stop);

test("a page is the only one that is open, and a sheet lies over the first tab", async () => {
  expect(firstPage("/help")).toBe("/help");
  const world = await openWorld();
  await start(world, firstPage("/bag"));
  expect(place()).toBe("/bag");
  expect(all()).toContain("Your bag");
  await close();
  expect(place()).toBe("/");
  expect(wrong).toEqual([]);
}, 120_000);
