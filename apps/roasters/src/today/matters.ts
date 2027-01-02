import type { BusinessBags, RoastPlan, Today, Waiting, Work, WorkLine } from "@eightblocks/contracts";
import { isHeld } from "@eightblocks/core/live";
import type { IconName } from "@eightblocks/phone/kit/icon";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import type { Shade } from "../kit/parts";
import { heads } from "../orders/people";
import { paths } from "../paths";
import { asksAbout } from "../problems/says";
import { greenIn, isBegun, toWeigh } from "../roast/plan";
import { whoHears } from "../roast/who-hears";
import { isHanded, type LineHere } from "../taps/after";

// What the first page says (roasters 2.1 to 2.14). One thing is to be done now, and it is as large as the screen. Everything else is one line below
// it. Nothing here asks anybody: it puts one answer of our server into an order and into words.

export interface DayRow {
  readonly key: string;
  readonly icon: IconName;
  readonly shade?: Shade;
  readonly title: string;
  readonly sub?: string;
  /** Not there: whoever reads it can do nothing about it. */
  readonly to?: Href;
  /** Of the coffee it is about. */
  readonly color?: string;
}
export interface CoffeeCount {
  readonly name: string;
  readonly color: string;
  readonly says: string;
  /** So many rings: the batches of it. */
  readonly rings?: number;
}
export type Stage =
  | { readonly is: "here"; readonly who: Waiting }
  | { readonly is: "door"; readonly who: Waiting }
  | {
      /** A roast was stopped, and nobody has said that its bags are off the shelf. The next one at the counter may be asking for it. */
      readonly is: "stop";
      readonly id: string;
      readonly title: string;
      readonly why: string;
    }
  | { readonly is: "late_roast"; readonly on: string; readonly people: number }
  | {
      readonly is: "late_ready";
      readonly lines: readonly WorkLine[];
      readonly promised: string | null;
      readonly times: readonly string[];
    }
  | {
      readonly is: "shelf";
      readonly bags: number;
      readonly people: number;
      readonly by: string | null;
      readonly coffees: readonly CoffeeCount[];
    }
  | { readonly is: "count"; readonly bags: number; readonly people: number; readonly closes: string }
  | {
      /** Ready bags that were sold, and still stand with those that anybody can buy. */
      readonly is: "keep";
      readonly bags: number;
      readonly to: Href;
      readonly coffees: readonly CoffeeCount[];
    }
  | {
      readonly is: "roast";
      readonly on: string;
      readonly pounds: string;
      readonly sub: string;
      readonly coffees: readonly CoffeeCount[];
      /** Some of it is done. */
      readonly isBegun: boolean;
    }
  | {
      readonly is: "pack";
      readonly on: string;
      readonly left: number;
      readonly of: number;
      readonly people: number;
      readonly at: string | null;
    }
  | { readonly is: "calm"; readonly isClosedToday: boolean };

export interface Hour {
  readonly key: string;
  readonly at: string;
  readonly title: string;
  readonly sub?: string;
  readonly isNow?: boolean;
  readonly to?: Href;
}
export interface DayShown {
  readonly stage: Stage;
  readonly rows: readonly DayRow[];
  /** Bags on the shelf, for whoever has them beside the stage. */
  readonly shelf: readonly LineHere[];
  readonly hours: readonly Hour[];
}

/** One of two coffees can be stopped. Then only the other one is put on the shelf, or handed over. */
export const bagsIn = (lines: readonly WorkLine[]): number =>
  lines.reduce((n, o) => n + w.thatGo(o.items).reduce((m, i) => m + i.quantity, 0), 0);
export const personCount = (n: number): string => w.count(n, "person", "people");
/** "Dana W., Elena R., and 4 more" */
export function names(lines: readonly { readonly name: string }[], most = 2): string {
  const all = [...new Set(lines.map((o) => o.name))];
  if (all.length <= most + 1) return w.list(all);
  return `${all.slice(0, most).join(", ")}, and ${all.length - most} more`;
}
/** "Ethiopia Guji Hambela": 5 bags. What there is most of stands first. */
export function byCoffee(lines: readonly WorkLine[]): readonly CoffeeCount[] {
  const all = new Map<string, { name: string; color: string; bags: number }>();
  for (const item of lines.flatMap((o) => w.thatGo(o.items))) {
    const one = all.get(item.product) ?? { name: item.name, color: item.look.color, bags: 0 };
    all.set(item.product, { ...one, bags: one.bags + item.quantity });
  }
  return [...all.values()]
    .sort((a, b) => b.bags - a.bags || a.name.localeCompare(b.name))
    .map(({ name, color, bags }) => ({ name, color, says: w.count(bags, "bag") }));
}

/** "32.2": green coffee is weighed in tenths. "1,087": nobody looks for a tenth in so much. */
export const tenths = (grams: number): string => toWeigh(grams, "lb");
/** "about 2½ hours" */
export const roughly = (minutes: number): string => {
  const halves = Math.max(1, Math.round(minutes / 30));
  const [whole, half] = [Math.floor(halves / 2), halves % 2 === 1];
  return `about ${whole === 0 ? "half an hour" : `${whole}${half ? "½" : ""} hour${whole > 1 || half ? "s" : ""}`}`;
};

/** So long before closing the count becomes the large thing. From the morning on it is a line. */
const COUNT_FROM = 600_000;
/** An answer of yesterday, on a device that has no signal in the morning: that evening is over. */
const COUNT_UNTIL = 8 * 3_600_000;

export function dayOf(o: {
  readonly work: Pick<Work, "today" | "timeZone">;
  readonly today: Today;
  readonly here: readonly Waiting[];
  /** The plan of today's roast, once it is on the device. */
  readonly plan: RoastPlan | null;
  readonly toSetAside: readonly LineHere[];
  /** Ready bags that were sold in an order that is not complete yet. They still stand with those that anybody can buy. */
  readonly toKeep: readonly Today["toKeep"][number][];
  readonly pickups: readonly LineHere[];
  /** false: nobody picks up here, so the shop has no hours, and is not closed either. */
  readonly hasDoor?: boolean;
  /** Something else has the large place, so the stage is a line like the others. */
  readonly isStageSmall?: boolean;
}): DayShown {
  const { work, today: t, here, plan, hasDoor = true, isStageSmall = false } = o;
  const zone = work.timeZone;
  const dayOfMoment = (at: string) => w.dayAt(at, zone);
  const isOnShelf = (l: LineHere) => l.here?.what === "ready";
  const waiting = o.toSetAside.filter((l) => !isOnShelf(l) && !isHanded(l));
  const shelf = [...o.pickups, ...o.toSetAside.filter(isOnShelf)].filter((l) => !isHanded(l));
  /** Whoever comes for one of them can take it along. A bag of a stopped roast is not there for anybody. */
  const comes = shelf.filter((l) => !isHeld(l.state));
  // What was promised for today has to stand there soon. The rest waits for its own morning.
  const due = waiting.filter((l) => l.pickupFrom === null || dayOfMoment(l.pickupFrom) <= work.today);
  const later = waiting.filter((l) => !due.includes(l));

  const lateRoast = t.late.filter((l) => l.what === "roast");
  const lateReady = t.late.filter((l) => l.what === "ready" && waiting.some((x) => x.number === l.number));
  const lateBoxes = t.late.filter((l) => l.what === "box");
  const roast = t.roast?.on === work.today ? t.roast : null;
  const state = (plan ?? roast)?.state ?? null;
  const isRoasted = state?.is === "roasted";
  const toPack = plan?.bagsToPack ?? [];
  // Many shops never tick a bag. What stands on the shelf, or is gone, was packed.
  const isOut = new Set(
    [...o.pickups, ...o.toSetAside.filter((l) => !waiting.includes(l))].map((l) => l.number),
  );
  const unpacked = toPack.filter((b) => !b.packed && !isOut.has(b.number)).length;
  const counts = t.closing !== null && t.closing.counted === null && comes.length > 0;
  const untilClosing = t.closing ? Date.parse(t.closing.at) - Date.parse(t.now) : Number.POSITIVE_INFINITY;
  const closesSoon = untilClosing <= COUNT_FROM && untilClosing > -COUNT_UNTIL;

  const [keep, ...moreToKeep] = o.toKeep;
  const toTheKept = !keep ? null : moreToKeep.length === 0 ? paths.order(keep.number) : paths.shelf;

  const stage = ((): Stage => {
    const [first] = here;
    if (first) return { is: first.kind === "door" ? "door" : "here", who: first };
    const [stop] = t.stops;
    if (stop) return { is: "stop", id: stop.id, ...w.offTheShelf(stop) };
    const [notRoasted] = lateRoast;
    if (notRoasted?.roastOn) return { is: "late_roast", on: notRoasted.roastOn, people: heads(lateRoast) };
    if (lateReady.length > 0) {
      const promised =
        lateReady
          .map((l) => l.pickupFrom)
          .filter((p) => p !== null)
          .sort()[0] ?? null;
      return { is: "late_ready", lines: lateReady, promised, times: t.newTimes };
    }
    if (roast && isRoasted && unpacked > 0)
      return {
        is: "pack",
        on: roast.on,
        left: unpacked,
        of: toPack.length,
        people: heads(toPack),
        at: state?.is === "roasted" ? state.at : null,
      };
    if (due.length > 0) {
      const by =
        due
          .map((l) => l.pickupFrom)
          .filter((p) => p !== null)
          .sort()[0] ?? null;
      return { is: "shelf", bags: bagsIn(due), people: heads(due), by, coffees: byCoffee(due) };
    }
    if (counts && closesSoon && t.closing)
      return { is: "count", bags: bagsIn(comes), people: heads(comes), closes: t.closing.at };
    if (roast && !isRoasted && roast.grams > 0) return roastStage(roast, plan);
    if (toTheKept) return { is: "keep", bags: bagsIn(o.toKeep), to: toTheKept, coffees: byCoffee(o.toKeep) };
    return { is: "calm", isClosedToday: hasDoor && t.closing === null };
  })();

  const isLarge = (...some: readonly Stage["is"][]) => !isStageSmall && some.includes(stage.is);
  const rows: DayRow[] = [];
  const add = (when: boolean, row: DayRow) => {
    if (when) rows.push(row);
  };
  for (const s of t.stops) {
    if (isLarge("stop") && stage.is === "stop" && stage.id === s.id) continue;
    const { title, text } = w.offTheShelf(s);
    rows.push({ key: s.id, icon: "warning", shade: "red", title, sub: text, to: paths.stopped(s.id) });
  }
  const others = here.slice(1);
  add(others.length > 0, {
    key: "others",
    icon: "pin",
    shade: "blue",
    title: others.length === 1 ? `${others[0]?.name} is here, too` : `${others.length} more are here`,
    sub: others.length === 1 ? `Since ${w.time(others[0]?.since ?? t.now, zone)}` : names(others),
    to: paths.orders,
  });
  for (const q of t.questions)
    rows.push({
      key: q.id,
      icon: "clock",
      shade: "amber",
      title: asksAbout(q.kind, w.firstName(q.name)),
      sub: `One tap, by ${w.deadline(q.answerBy, zone, work.today)}`,
      to: paths.problem(q.id),
    });
  for (const o of t.keepBack) {
    const { title, text } = w.keepBoxBack({
      why: o.why,
      name: w.firstName(o.called),
      stays: o.items.filter((i) => i.stopped).map((i) => i.name),
    });
    rows.push({
      key: `keep ${o.number}`,
      icon: "truck",
      shade: "red",
      title,
      sub: text,
      to: paths.box(o.number),
    });
  }
  add(lateBoxes.length > 0, {
    key: "late boxes",
    icon: "truck",
    shade: "amber",
    title: lateBoxes.length === 1 ? "A box should have left" : `${lateBoxes.length} boxes should have left`,
    sub: `${w.withDot(names(lateBoxes))} ${lateBoxes.length === 1 ? "It has no label" : "They have no labels"} yet`,
    to: paths.ship,
  });
  if (toTheKept && !isLarge("keep"))
    rows.push({
      key: "keep",
      icon: "bag",
      shade: "blue",
      title: `Set aside ${w.count(bagsIn(o.toKeep), "ready bag")}`,
      sub: `Just sold to ${names(o.toKeep)}`,
      to: toTheKept,
    });
  add(!isLarge("shelf", "late_ready") && due.length > 0, {
    key: "due",
    icon: "orders",
    title: `${w.count(bagsIn(due), "bag")} for the shelf`,
    sub: `For ${personCount(heads(due))}`,
    to: paths.shelfReady,
  });
  add(!isLarge("count") && counts, {
    key: "count",
    icon: "check",
    title: "Count the shelf before you close",
    sub: `You close at ${w.time(t.closing?.at ?? t.now, zone)}`,
    to: paths.closing,
  });
  if (stage.is === "door") {
    // Whoever stands there has a line of their own, with a picture of the bag.
    const more = comes.filter((l) => !stage.who.orders.some((x) => x.number === l.number));
    add(more.length > 0, {
      key: "shelf",
      icon: "people",
      title: `${more.length} more can come today`,
      sub: `${names(more)} ${more.length === 1 ? "hears" : "hear"} about a new time`,
      to: paths.orders,
    });
  } else
    add(comes.length > 0, {
      key: "shelf",
      icon: "orders",
      title:
        stage.is === "roast"
          ? `${w.count(bagsIn(comes), "bag")} on the shelf`
          : `${w.count(comes.length, "pickup")} on the shelf`,
      sub: names(comes),
      to: paths.orders,
    });
  add(t.toShip.length > 0, {
    key: "boxes",
    icon: "truck",
    ...(isMailTooLate(t) ? { shade: "amber" } : {}),
    title: `${w.count(t.toShip.length, "box", "boxes")} to send`,
    sub: mailSays(t, zone),
    to: paths.ship,
  });
  for (const b of t.forBusinesses)
    rows.push({
      key: b.number,
      icon: "store",
      ...(b.state.is === "stays_in_shop" ? { shade: "red" as const } : {}),
      ...forBusiness(b),
      to: paths.business(b.number),
    });
  for (const o of t.cameBack)
    rows.push({
      key: `back ${o.number}`,
      icon: "truck",
      shade: "amber",
      title: `${w.firstName(o.called)}’s box is back`,
      sub: o.coffees,
      to: paths.order(o.number),
    });
  for (const o of t.offShelf)
    rows.push({
      key: `off ${o.number}`,
      icon: "orders",
      title: o.cameBack
        ? `${w.firstName(o.called)}’s box is back, and nobody waits for it`
        : `Take ${w.firstName(o.called)}’s ${o.bags === 1 ? "bag" : "bags"} off the shelf`,
      sub: w.whyNobodys(o),
      to: paths.order(o.number),
    });
  add(!isLarge("roast", "late_roast") && roast !== null && !isRoasted && roast.grams > 0, {
    key: "roast",
    icon: "flame",
    title: "Roast today",
    sub: `${w.count(roast?.bags ?? 0, "bag")} for ${w.count(roast?.orders ?? 0, "order")}`,
    to: paths.roast,
  });
  add(!isLarge("pack") && roast !== null && isRoasted && unpacked > 0, {
    key: "pack",
    icon: "bag",
    title: `${w.count(unpacked, "bag")} to pack`,
    sub: "From today’s roast",
    to: paths.pack(roast?.on ?? work.today),
  });
  add(later.length > 0, {
    key: "later",
    icon: "bag",
    title: `${w.count(bagsIn(later), "bag")} for the shelf ${w.when(dayOfMoment(later[0]?.pickupFrom ?? t.now), work.today)}`,
    sub: `For ${personCount(heads(later))}, by ${w.time(later[0]?.pickupFrom ?? t.now, zone)}`,
    to: paths.pack(later.find((l) => l.roastedOn)?.roastedOn ?? work.today),
  });
  add(t.fresher.length > 0 && stage.is === "calm", {
    key: "new",
    icon: "orders",
    title: w.count(t.fresher.length, "new order"),
    sub: `Since yesterday. ${names(t.fresher)}`,
    to: paths.orders,
  });

  return {
    stage,
    rows,
    shelf,
    hours: hoursOf({ t, zone, today: work.today, stage, roast, isRoasted, plan, shelf: comes, due, later }),
  };
}

/** What there is to roast today, coffee by coffee. */
export function roastStage(
  roast: NonNullable<Today["roast"]>,
  plan: RoastPlan | null,
): Extract<Stage, { readonly is: "roast" }> {
  const batches = roast.batches === null ? null : w.count(roast.batches, "batch", "batches");
  const minutes = plan?.minutes ?? null;
  const green = plan
    ? greenIn(plan)
    : roast.coffees.reduce((n, c) => n + (c.batches && c.eachGrams ? c.batches * c.eachGrams : c.grams), 0);
  const coffees: CoffeeCount[] = plan
    ? plan.coffees
        .filter((c) => c.grams > 0)
        .map((c) => ({
          name: c.name,
          color: c.look.color,
          says: c.batches
            ? `${c.batches.count} × ${tenths(c.batches.eachGrams)} lb`
            : `${tenths(c.greenGrams)} lb`,
          rings: c.batches?.count ?? 0,
        }))
    : roast.coffees.map((c) => ({
        name: c.name,
        color: "straw",
        says: c.batches && c.eachGrams ? `${c.batches} × ${tenths(c.eachGrams)} lb` : `${tenths(c.grams)} lb`,
      }));
  return {
    is: "roast",
    on: roast.on,
    pounds: tenths(green || roast.grams),
    sub: [batches, minutes ? roughly(minutes) : null].filter(Boolean).join(", "),
    coffees,
    isBegun: plan !== null && isBegun(plan),
  };
}

/** "No labels yet", "One of 3 has its label" */
function labelsOf(boxes: readonly WorkLine[]): string {
  const printed = boxes.filter((b) => b.label).length;
  if (printed === 0) return boxes.length === 1 ? "No label yet" : "No labels yet";
  if (printed === boxes.length) return "The labels are printed";
  return `${printed} of ${boxes.length} labels are printed`;
}

/** On this day the shop closes before the mail comes, so somebody has to do something about the boxes (rule 42). */
const isMailTooLate = (t: Pick<Today, "mailAt" | "closing">): boolean =>
  t.mailAt !== null && t.closing !== null && Date.parse(t.mailAt) > Date.parse(t.closing.at);
/** "No labels yet. The mail comes at 1:30 pm" */
function mailSays(t: Pick<Today, "mailAt" | "closing" | "toShip">, zone: string): string {
  const labels = labelsOf(t.toShip);
  if (!t.mailAt) return labels;
  if (isMailTooLate(t) && t.closing)
    return `The mail comes at ${w.time(t.mailAt, zone)}, and you close at ${w.time(t.closing.at, zone)}`;
  return `${labels}. The mail comes at ${w.time(t.mailAt, zone)}`;
}

/** "Take Café Luz its 5 lb", "Fullerton Studio picks up 10 lb" */
export function forBusiness(b: BusinessBags): { readonly title: string; readonly sub: string } {
  const pounds = b.lines.reduce((n, l) => n + l.bags, 0) * 5;
  const what = w.list([...new Set(b.lines.map((l) => w.shortCoffee(l.name)))]);
  if (b.state.is === "stays_in_shop")
    return {
      title: `Keep the ${pounds} lb for ${b.company} here`,
      sub: `${w.list(b.stopped.map(w.shortCoffee))} ${b.stopped.length === 1 ? "was" : "were"} stopped`,
    };
  return b.getsThere === "delivery"
    ? { title: `Take ${b.company} its ${pounds} lb`, sub: what }
    : b.getsThere === "pickup"
      ? { title: `${b.company} picks up ${pounds} lb`, sub: what }
      : { title: `Send ${b.company} its ${pounds} lb`, sub: what };
}

/** The day as it goes, for a tablet that has room for it: what is now, and what comes after it. */
function hoursOf(o: {
  readonly t: Today;
  readonly zone: string;
  readonly today: string;
  readonly stage: Stage;
  readonly roast: Today["roast"];
  readonly isRoasted: boolean;
  readonly plan: RoastPlan | null;
  readonly shelf: readonly WorkLine[];
  readonly due: readonly WorkLine[];
  readonly later: readonly WorkLine[];
}): readonly Hour[] {
  const { t, zone, today, stage, roast, isRoasted, plan } = o;
  const time = (at: string) => w.time(at, zone).replace(" am", "").replace(/ pm$/, " pm");
  const now = time(t.now);
  const hours: Hour[] = [];
  if (stage.is === "shelf")
    hours.push({
      key: "shelf",
      at: now,
      title: `Put ${w.count(stage.bags, "bag")} on the shelf`,
      ...(stage.by ? { sub: `They were promised for ${w.time(stage.by, zone)}` } : {}),
      isNow: true,
      to: paths.shelfReady,
    });
  if (roast && !isRoasted && roast.grams > 0) {
    const batches = roast.batches ?? 0;
    // How many is known with the plan, which comes a moment later. Until then no number stands here that changes right away.
    const hear = plan ? heads(whoHears(plan, plan.coffees)) : null;
    hours.push({
      key: "roast",
      at: stage.is === "roast" ? now : "Then",
      title: batches ? `Roast ${w.count(batches, "batch", "batches")}` : "Roast",
      ...(plan?.coffees[0] ? { sub: `${w.shortCoffee(plan.coffees[0].name)} first` } : {}),
      isNow: stage.is === "roast",
      to: paths.roast,
    });
    // While people still order for it there is nothing to say yet.
    if ((plan ?? roast).state.is !== "open")
      hours.push({
        key: "say",
        at: "Then",
        title: "Say that everything is roasted",
        ...((hear ?? roast.orders) > 0
          ? {
              sub: `${hear === null ? "People" : personCount(hear)} ${hear === 1 ? "is" : "are"} waiting to hear`,
            }
          : {}),
        to: paths.allRoasted(roast.on),
      });
  }
  for (const b of t.forBusinesses)
    hours.push({
      key: b.number,
      at: "Today",
      title: forBusiness(b).title,
      // Why it stays here. What is in it is on its page.
      ...(b.state.is === "stays_in_shop" ? { sub: forBusiness(b).sub } : {}),
      to: paths.business(b.number),
    });
  if (t.toShip.length > 0)
    hours.push({
      key: "boxes",
      at: t.mailAt && !isMailTooLate(t) ? time(t.mailAt) : "Today",
      title: isMailTooLate(t)
        ? `${w.count(t.toShip.length, "box", "boxes")} to send`
        : `${w.count(t.toShip.length, "box goes", "boxes go")} with the mail`,
      sub: isMailTooLate(t) ? mailSays(t, zone) : labelsOf(t.toShip),
      to: paths.ship,
    });
  if (t.closing && Date.parse(t.closing.at) > Date.parse(t.now)) {
    if (o.shelf.length + o.due.length > 0 && !t.closing.counted)
      hours.push({
        key: "count",
        at: time(new Date(Date.parse(t.closing.at) - 600_000).toISOString()),
        title: "Count the shelf",
        sub: `Then you close at ${w.time(t.closing.at, zone)}`,
        to: paths.closing,
      });
    else hours.push({ key: "close", at: time(t.closing.at), title: "You close" });
  }
  const bags = plan?.bagsToPack.length ?? roast?.bags ?? 0;
  const orders = plan ? new Set(plan.bagsToPack.map((b) => b.number)).size : (roast?.orders ?? 0);
  if (roast && bags > 0 && (plan?.bagsToPack.some((b) => !b.packed) ?? true))
    hours.push({
      key: "pack",
      at: "Then",
      title: `Pack ${w.count(bags, "bag")} for ${w.count(orders, "order")}`,
      isNow: stage.is === "pack",
      to: paths.pack(roast.on),
    });
  if (t.next && w.dayAt(t.next.orderBy, zone) === today)
    hours.push({
      key: "orders",
      at: time(t.next.orderBy),
      title: `Orders close for ${w.roastOf(t.next.on, today)}`,
      sub: `${w.count(t.next.bags, "bag")} so far`,
      to: paths.roastDay(t.next.on),
    });
  const [tomorrow] = o.later;
  if (tomorrow?.pickupFrom)
    hours.push({
      key: "tomorrow",
      at: w.sentence(w.when(w.dayAt(tomorrow.pickupFrom, zone), today)),
      title: `Pickup from ${w.time(tomorrow.pickupFrom, zone)}`,
    });
  return hours;
}
