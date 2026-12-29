import { readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, jest, test } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { ExpoRoot, router } from "expo-router";
import { Alert, Share } from "react-native";
import { addressesOf, openWorld, type World } from "./world";

// Every page once, and every button on it, in the code that a phone runs: what the walk through a browser (apps/e2e/app) never touches.
// No picture is made here. A page is all right when it says something, and nothing complains.

const { locked, kept, line } = globalThis.phone;

const APP = path.resolve(__dirname, "../../app");
const FILES = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter((f) =>
  /^(?!.*\.web\.).*\.tsx?$/.test(f),
);
/** The files of the pages, as Metro hands them to the router. */
const routes = Object.assign((file: string) => require(path.join(APP, file)), {
  id: "app",
  keys: () => FILES.map((f) => `./${f}`),
  resolve: (file: string) => file,
});
/** "app/order/[number]/index.tsx" is the page behind "/order/EB-1001?item=2". */
const pages = FILES.filter((f) => !/(^|\/)(_layout|\+[\w-]+)\.tsx?$/.test(f)).map(
  (f) =>
    `/${f
      .replace(/\.tsx$/, "")
      .replace("(tabs)/", "")
      .replace(/(^|\/)index$/, "")}`,
);

/** What complains, and where. */
const wrong: string[] = [];
let where = "";
const complain = (...said: readonly unknown[]) => {
  const text = said.map((s) => (s instanceof Error ? s.stack : String(s))).join(" ");
  // Jest looks to it like the app that Expo lends for trying things out.
  if (/Expo Go/.test(text)) return;
  const ours = text.match(/apps\/mobile\/(?:src|app)\/[^)\s]+/g)?.slice(0, 3) ?? [];
  wrong.push(`${where}: ${text.split("\n")[0]} ${ours.join(" ")}`);
};
process.on("unhandledRejection", complain);

interface Part {
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly (Part | string)[];
}
const wordsOf = (part: Part | string | null): string =>
  part === null ? "" : typeof part === "string" ? part : part.children.map(wordsOf).filter(Boolean).join(" ");
const all = () => wordsOf(screen.root as unknown as Part);

/** Everything that listens to a finger. */
function buttons(part: Part | string = screen.root as unknown as Part): readonly Part[] {
  if (typeof part === "string") return [];
  const below = part.children.flatMap((c) => buttons(c));
  return typeof part.props.onClick === "function" ? [part, ...below] : below;
}
const nameOf = (b: Part): string => String(b.props.accessibilityLabel ?? wordsOf(b)).slice(0, 60);

/** Until every answer has come and been drawn. */
async function settle(): Promise<void> {
  for (let i = 0, quiet = 0; i < 300 && quiet < 2; i++) {
    await act(async () => {
      await new Promise((later) => setTimeout(later, 20));
    });
    quiet = line.open === 0 ? quiet + 1 : 0;
  }
}
const open = async (address: string) => {
  where = address;
  await act(async () => router.push(address as never));
  await settle();
};
const close = async () => {
  await act(async () => {
    if (router.canDismiss()) router.dismissAll();
  });
  await settle();
};

const press = async (run: () => void) => {
  await act(async () => run());
  await settle();
};
const finger = { nativeEvent: {}, preventDefault() {}, stopPropagation() {}, persist() {} };
const pressOn = (b: Part) => press(() => (b.props.onClick as (e: typeof finger) => void)(finger));

/** A question over the page, and what its buttons do. The first one says no, the last one yes. */
interface Question {
  readonly title: string;
  readonly answers: readonly (() => unknown)[];
}
/** An iPhone asks it by itself. On Android it is one of our own. */
let asked: Question | null = null;
function question(): Question | null {
  const find = (part: Part | string): Part | undefined => {
    if (typeof part === "string") return undefined;
    if (part.props.role === "alertdialog") return part;
    for (const c of part.children) {
      const found = find(c);
      if (found) return found;
    }
    return undefined;
  };
  const ours = find(screen.root as unknown as Part);
  if (!ours) return asked;
  return {
    title: String(ours.props["aria-label"] ?? ours.props.accessibilityLabel),
    answers: buttons(ours).map((b) => () => pressOn(b)),
  };
}
const answer = async (which: 0 | -1) => {
  const how = question()?.answers.at(which);
  asked = null;
  await how?.();
  await settle();
};

let world: World;
beforeAll(async () => {
  jest.spyOn(console, "error").mockImplementation(complain);
  jest.spyOn(console, "warn").mockImplementation(complain);
  jest.spyOn(Alert, "alert").mockImplementation((title, _text, asks = []) => {
    asked = { title: title ?? "", answers: asks.map((a) => () => press(() => a.onPress?.())) };
  });
  jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  world = await openWorld();
  // It is the day of the world. Only the date stands still: everything that waits goes on.
  jest.useFakeTimers({
    now: new Date(world.now),
    doNotFake: [
      "setTimeout",
      "setInterval",
      "setImmediate",
      "clearTimeout",
      "clearInterval",
      "clearImmediate",
      "nextTick",
      "queueMicrotask",
      "performance",
      "hrtime",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
    ],
  });
  const jar = world.cookies.map(({ name, value }) => [name, { value, until: null }]);
  locked.set("cookies", JSON.stringify(Object.fromEntries(jar)));
  const area = { market: "chicago", slug: "logan-square", name: "Logan Square" };
  for (const [key, value] of Object.entries({ first_opened: true, welcomed: true, area }))
    kept.set(key, JSON.stringify(value));
  process.env.EXPO_ROUTER_IMPORT_MODE = "sync";
  where = "/";
  await render(<ExpoRoot context={routes} location="/" />);
  await settle();
}, 120_000);

afterAll(async () => {
  await screen.unmount();
  jest.useRealTimers();
});

const isPageOf = (address: string, page: string): boolean =>
  new RegExp(`^${page.replace(/\/$/, "").replace(/\[[^\]]+\]/g, "[^/?]+")}/?(\\?|$)`).test(address);

const TABS = ["/", "/shop", "/orders", "/shelf", "/search"];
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
    if (all() === below && !TABS.includes(address)) empty.push(address);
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
      where = `${address} [${name}]`;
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
