import {
  getRoast,
  getRoastDays,
  getToday,
  getWeekSoFar,
  getWork,
  type Me,
  type RoastPlan,
  type WeekSoFar,
  whoAmI,
} from "@eightblocks/contracts";
import { answerOf, onAnswers } from "@eightblocks/phone/api/query";
import { isBrowser } from "@eightblocks/phone/look/os";
import { keptValue } from "@eightblocks/phone/platform/kept-value";
import { now } from "@eightblocks/phone/platform/now";
import * as w from "@eightblocks/words";
import { useEffect } from "react";
import { AppState } from "react-native";
import { outside } from "../platform/outside";
import { isHanded, linesAfter, planAfter } from "../taps/after";
import { keptTaps } from "../taps/queue";
import { iconMenu } from "./icon-menu";
import { opens } from "./opens";
import { sayings } from "./sayings";
import { type AllSays, allTurns, type Facts, type ShopSays, shopTurns, type Turn } from "./turns";
import { widgets } from "./widgets";
import type { OfShops } from "./widgets.types";

// What the app leaves on the phone when it is closed: the widgets, the menu behind the icon, and what Siri says (roasters 9.4 to 9.7). It is written
// anew each time the app opens, when something in it changes, and when our server wakes it.

/** Nobody chooses between more. */
const MOST = 5;
const QUARTER = 900;

/** One question that has no answer takes only its own part along. */
const orNull = <T>(asked: Promise<T>): Promise<T | null> => asked.catch(() => null);

/** Asks for what is older than this, and takes the rest from the phone. */
async function factsOf(shop: Me["shops"][number], seconds: number): Promise<Facts> {
  const params = { shop: shop.slug };
  const [work, today] = await Promise.all([
    answerOf(getWork, { params }, seconds),
    shop.role === "accountant" ? null : answerOf(getToday, { params }, seconds),
  ]);
  const taps = keptTaps(shop.slug);
  const isRoastDay = today?.roast?.on === work.today;
  const leads = shop.role === "owner" || shop.role === "manager";
  const [plan, week, days] = await Promise.all([
    isRoastDay
      ? orNull<RoastPlan>(answerOf(getRoast, { params: { ...params, on: work.today } }, seconds))
      : null,
    shop.role === "staff"
      ? null
      : keptValue<boolean>("lock_numbers")
        ? ("locked" as const)
        : orNull<WeekSoFar>(answerOf(getWeekSoFar, { params }, QUARTER)),
    leads ? orNull(answerOf(getRoastDays, { params }, QUARTER)) : null,
  ]);
  return {
    slug: shop.slug,
    work,
    day: work.today,
    today: today && { ...today, pickups: linesAfter(today.pickups, taps).filter((l) => !isHanded(l)) },
    plan: plan && planAfter(plan, taps),
    week,
    days,
  };
}

/** Each part stands for itself: one that fails takes no other with it. The log of the phone says which one, and why. */
async function part(name: string, work: () => unknown): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.warn(`Outside, ${name}: ${String(error)}`);
  }
}

const only = <Says>(
  turns: readonly Turn<AllSays>[],
  of: (shop: ShopSays) => Says,
): readonly Turn<OfShops<Says>>[] =>
  turns.map(({ from, says }) => ({
    from,
    says: {
      last: says.last,
      shops: Object.fromEntries(Object.entries(says.shops).map(([slug, shop]) => [slug, of(shop)])),
    },
  }));

async function write(turns: readonly Turn<AllSays>[]): Promise<void> {
  await part("roast", () => widgets.roast(only(turns, (s) => s.roast)));
  await part("shelf", () => widgets.shelf(only(turns, (s) => s.shelf)));
  await part("week", () => widgets.week(only(turns, (s) => s.week)));
  await part("next", () => widgets.next(only(turns, (s) => s.next)));
  await part("moments", () => outside.wakeWidgets(turns.map((t) => t.from)));
  await part("sayings", () => outside.setSayings(sayings(turns)));
}

/** When the last one began. One that never ends must not keep all later ones away. */
let since = 0;
const LONG_ENOUGH = 60_000;
const isAtWork = (): boolean => Date.now() - since < LONG_ENOUGH;
/** Writes all of it. `seconds`: so old an answer may be. */
export async function bringOutside(seconds = 60): Promise<void> {
  if (isBrowser || isAtWork()) return;
  since = Date.now();
  try {
    const { me } = await answerOf(whoAmI, {}, seconds);
    const shops = (me?.shops ?? []).slice(0, MOST);
    const chosen = keptValue<string>("shop");
    const last = shops.find((s) => s.slug === chosen)?.slug ?? shops[0]?.slug ?? "";
    const at = now();
    const said: Record<string, readonly Turn<ShopSays>[]> = {};
    for (const shop of shops) {
      const facts = await orNull(factsOf(shop, seconds));
      if (facts) said[shop.slug] = shopTurns(facts, at, opens);
    }
    // No signal: what stands there says from when it is. An empty one would say nothing.
    if (shops.length > 0 && Object.keys(said).length === 0) return;
    await part("shops", () => widgets.shops(shops.map((s) => ({ slug: s.slug, name: w.shortShop(s.name) }))));
    await write(shops.length === 0 ? nobody(at) : allTurns(said, last));
    const role = shops.find((s) => s.slug === last)?.role;
    await part("menu", () =>
      iconMenu({
        isIn: role !== undefined && role !== "accountant",
        leads: role === "owner" || role === "manager",
      }),
    );
  } finally {
    since = 0;
  }
}
const nobody = (at: Date): readonly Turn<AllSays>[] => [
  { from: at.getTime(), says: { shops: {}, last: "" } },
];

/** They signed out: nothing of the shop stays on a screen that anybody can see. */
export async function clearOutside(): Promise<void> {
  if (isBrowser) return;
  await part("shops", () => widgets.shops([]));
  await write(nobody(now()));
  await part("menu", () => iconMenu({ isIn: false, leads: false }));
}

/** Something that stands outside has a new answer. A few of them come together, and are written once. */
const ABOUT = new Set<string>([getToday.id, getRoast.id, getWeekSoFar.id, getRoastDays.id]);
const TOGETHER = 3_000;

/** Stands once in the app. */
export function useOutsideIsRight(): void {
  useEffect(() => {
    if (isBrowser) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bring = (seconds?: number) => void part("facts", () => bringOutside(seconds));
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => bring(600), TOGETHER);
    };
    bring();
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") bring();
    });
    const answers = onAnswers((id) => {
      if (ABOUT.has(id) && !isAtWork()) soon();
    });
    return () => {
      clearTimeout(timer);
      app.remove();
      answers();
    };
  }, []);
}
