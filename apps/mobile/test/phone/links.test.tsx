import { afterAll, expect, test } from "@jest/globals";
import { act } from "@testing-library/react-native";
import { all, close, open, place, settle, start, stop, wrong } from "./app";
import { openWorld } from "./world";

// A link opens the app, from an email or from a message (app/+native-intent.ts).

/** The page that comes for it. null: it is open already. `initial`: the app was closed. */
const comes = (link: string, initial: boolean): string | null => {
  const { redirectSystemPath } = require("../../app/+native-intent");
  return redirectSystemPath({ path: `https://eightblocks.market${link}`, initial });
};
afterAll(stop);

test("a sheet lies over the first tab, and over a tab lies nothing", async () => {
  expect(comes("/help", true)).toBe("/help");
  const world = await openWorld();
  await start(world, comes("/bag", true) ?? "");
  expect(place()).toBe("/bag");
  expect(all()).toContain("Your bag");
  await close();
  expect(place()).toBe("/");

  expect(comes("/help", false)).toBe("/help");
  await open("/help");
  await open("/bag");
  await act(async () => {
    expect(comes("/orders", false)).toBeNull();
  });
  await settle();
  expect(place()).toBe("/orders");
  // Below it is no page anymore: it stays where it is.
  await close();
  expect(place()).toBe("/orders");
  expect(wrong).toEqual([]);
}, 120_000);
