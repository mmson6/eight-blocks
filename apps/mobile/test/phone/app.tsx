import { readdirSync } from "node:fs";
import path from "node:path";
import { jest } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { ExpoRoot, router, useNavigationContainerRef, usePathname } from "expo-router";
import { type ComponentType, useEffect } from "react";
import { Alert, Share } from "react-native";
import type { World } from "./world";

/** The whole app in the hand of a test: it opens pages, presses what listens to a finger, and hears whatever complains. */

const { locked, kept, line } = globalThis.phone;

const APP = path.resolve(__dirname, "../../app");
const FILES = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter((f) =>
  /^(?!.*\.web\.).*\.tsx?$/.test(f),
);
let here = "/";
/** The address of the page on top. */
export const place = (): string => here;
function Place() {
  const now = usePathname();
  const container = useNavigationContainerRef();
  useEffect(() => {
    here = now;
    // A button that pushes a tab like a page lays all tabs over the ones that are there.
    const open = container.current?.getRootState()?.routes[0]?.state?.routes ?? [];
    if (open.filter((r) => r.name === "(tabs)").length > 1) complain("The tabs are open twice.");
  }, [now, container]);
  return null;
}
const fileOf = (file: string) => require(path.join(APP, file)) as { readonly default: ComponentType };
/** The files of the pages, as Metro hands them to the router. Around all of them it also says where we are. */
const routes = Object.assign(
  (file: string) => (file === "./_layout.tsx" ? { default: Around } : fileOf(file)),
  {
    id: "app",
    keys: () => FILES.map((f) => `./${f}`),
    resolve: (file: string) => file,
  },
);
function Around() {
  const Root = fileOf("./_layout.tsx").default;
  return (
    <>
      <Root />
      <Place />
    </>
  );
}
/** "app/order/[number]/index.tsx" is the page behind "/order/EB-1001?item=2". */
export const pages = FILES.filter((f) => !/(^|\/)(_layout|\+[\w-]+)\.tsx?$/.test(f)).map(
  (f) =>
    `/${f
      .replace(/\.tsx$/, "")
      .replace("(tabs)/", "")
      .replace(/(^|\/)index$/, "")}`,
);

/** What complains, and where. */
export const wrong: string[] = [];
let where = "";
export const isAt = (place: string): void => {
  where = place;
};
export const complain = (...said: readonly unknown[]) => {
  const text = said.map((s) => (s instanceof Error ? s.stack : String(s))).join(" ");
  // Jest looks to it like the app that Expo lends for trying things out.
  if (/Expo Go/.test(text)) return;
  const ours = text.match(/apps\/mobile\/(?:src|app)\/[^)\s]+/g)?.slice(0, 3) ?? [];
  wrong.push(`${where}: ${text.split("\n")[0]} ${ours.join(" ")}`);
};
process.on("unhandledRejection", complain);

export interface Part {
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly (Part | string)[];
}
const root = () => screen.root as unknown as Part;
const wordsOf = (part: Part | string | null): string =>
  part === null ? "" : typeof part === "string" ? part : part.children.map(wordsOf).filter(Boolean).join(" ");
/** Every word that stands on the phone now. */
export const all = () => wordsOf(root());

/** Everything that listens to a finger. */
export function buttons(part: Part | string = root()): readonly Part[] {
  if (typeof part === "string") return [];
  const below = part.children.flatMap((c) => buttons(c));
  return typeof part.props.onClick === "function" ? [part, ...below] : below;
}
export const nameOf = (b: Part): string => String(b.props.accessibilityLabel ?? wordsOf(b)).slice(0, 60);

/** Until every answer has come and been drawn. */
export async function settle(): Promise<void> {
  for (let i = 0, quiet = 0; i < 300 && quiet < 2; i++) {
    await act(async () => {
      await new Promise((later) => setTimeout(later, 20));
    });
    quiet = line.open === 0 ? quiet + 1 : 0;
  }
}
export const open = async (address: string) => {
  where = address;
  await act(async () => router.push(address as never));
  await settle();
};
export const close = async () => {
  await act(async () => {
    if (router.canDismiss()) router.dismissAll();
  });
  await settle();
  // The played parts write down each call, and with it the whole page that made it. After a thousand pages that is two gigabytes.
  jest.clearAllMocks();
};

export const press = async (run: () => void) => {
  await act(async () => run());
  await settle();
};
const finger = { nativeEvent: {}, preventDefault() {}, stopPropagation() {}, persist() {} };
export const pressOn = (b: Part) => press(() => (b.props.onClick as (e: typeof finger) => void)(finger));

/** A question over the page, and what its buttons do. The first one says no, the last one yes. */
interface Question {
  readonly title: string;
  readonly answers: readonly (() => unknown)[];
}
/** An iPhone asks it by itself. On Android it is one of our own. */
let asked: Question | null = null;
export function question(): Question | null {
  const find = (part: Part | string): Part | undefined => {
    if (typeof part === "string") return undefined;
    if (part.props.role === "alertdialog") return part;
    for (const c of part.children) {
      const found = find(c);
      if (found) return found;
    }
    return undefined;
  };
  const ours = find(root());
  if (!ours) return asked;
  return {
    title: String(ours.props["aria-label"] ?? ours.props.accessibilityLabel),
    answers: buttons(ours).map((b) => () => pressOn(b)),
  };
}
export const answer = async (which: 0 | -1) => {
  const how = question()?.answers.at(which);
  asked = null;
  await how?.();
  await settle();
};

/** Somebody opens the app: signed in, with a neighborhood, on the day of the pretend world. `at`: a link has started it there. */
export async function start(world: World, at = "/"): Promise<void> {
  jest.spyOn(console, "error").mockImplementation(complain);
  jest.spyOn(console, "warn").mockImplementation(complain);
  jest.spyOn(Alert, "alert").mockImplementation((title, _text, asks = []) => {
    asked = { title: title ?? "", answers: asks.map((a) => () => press(() => a.onPress?.())) };
  });
  jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  // Only the date stands still: everything that waits goes on.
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
  await render(<ExpoRoot context={routes} location={at} />);
  await settle();
}
export async function stop(): Promise<void> {
  await screen.unmount();
  jest.useRealTimers();
}
