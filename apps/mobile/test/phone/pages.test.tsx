import { afterAll, beforeAll, expect, test } from "@jest/globals";
import {
  all,
  answer,
  buttons,
  close,
  complain,
  isAt,
  nameOf,
  open,
  type Part,
  pages,
  pressOn,
  question,
  start,
  stop,
  wrong,
} from "./app";
import { addressesOf, openWorld, type World } from "./world";

// Every page once, and every button on it, in the code that a phone runs: what the walk through a browser (apps/e2e/app) never touches.
// No picture is made here. A page is all right when it says something, and nothing complains.

let world: World;
beforeAll(async () => {
  world = await openWorld();
  await start(world);
}, 120_000);
afterAll(stop);

const isPageOf = (address: string, page: string): boolean =>
  new RegExp(`^${page.replace(/\/$/, "").replace(/\[[^\]]+\]/g, "[^/?]+")}/?(\\?|$)`).test(address);

const TABS = ["/", "/shop", "/orders", "/shelf", "/search"];
/** Her bag is empty, and two bags at home are open. So these lead on to a tab, and nothing of their own stays. */
const LEAD_ON = ["/checkout", "/brew-now"];
const addresses = () => addressesOf(require("../../src/paths").paths, world);
const NO_ANSWER = /This did not load|closed for a moment|needs a signal/;

test("every page opens", async () => {
  // Search is a tab on an iPhone and a page on Android, and each phone has only its own.
  const missing = pages.filter(
    (p) => !/^\/(search|find)$/.test(p) && !addresses().some((a) => isPageOf(a, p)),
  );
  expect(missing).toEqual([]);

  const empty: string[] = [];
  for (const address of addresses()) {
    const below = all();
    await open(address);
    if (all() === below && ![...TABS, ...LEAD_ON].includes(address)) empty.push(address);
    if (NO_ANSWER.test(all())) complain("no answer");
    await close();
  }
  expect(empty).toEqual([]);
  expect(wrong).toEqual([]);
}, 400_000);

test("everything can be pressed", async () => {
  let presses = 0;
  // All tabs are open from the start, so "/" has the buttons of all of them.
  for (const address of ["/", ...addresses().filter((a) => !TABS.includes(a))]) {
    const pressed = new Set<string>();
    for (;;) {
      const below = address === "/" ? 0 : buttons().length;
      if (address !== "/") await open(address);
      const next = buttons()
        .slice(below)
        .find((b) => !pressed.has(nameOf(b)));
      if (!next) break;
      const name = nameOf(next);
      pressed.add(name);
      isAt(`${address} [${name}]`);
      try {
        await pressOn(next);
        // Whoever is signed out sees nothing of all the rest.
        await answer(/^(Sign out|Delete your account)\?$/.test(question()?.title ?? "") ? 0 : -1);
      } catch (error) {
        complain(error);
      }
      if (NO_ANSWER.test(all())) complain("no answer");
      presses++;
      await close();
    }
    await close();
  }
  expect(wrong).toEqual([]);
  expect(presses).toBeGreaterThan(500);
}, 1_500_000);

test("signing out", async () => {
  await open("/settings");
  await pressOn(buttons().find((b) => nameOf(b) === "Sign out") as Part);
  expect(question()?.title).toBe("Sign out?");
  await answer(-1);
  await close();
  await open("/you");
  expect(all()).toContain("Sign in");
  expect(wrong).toEqual([]);
}, 60_000);
