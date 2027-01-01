import { ITS_ME_MINUTES, KEEP_AFTER_HOLD_DAYS, TELL_SHOP_ON_DAY } from "@eightblocks/core/live";
import {
  count,
  dateName,
  dayAt,
  daysLong,
  firstName,
  minutesLong,
  nearDay,
  numberWord,
  onDay,
  sentence,
  shortCoffee,
  time,
  weekdayName,
} from "./base";
import type { NoticeWords } from "./notices";

// What the phones and the tablets of a shop show (docs/JOBS_AND_MESSAGES.md, part 3). Everybody who walks past can read a locked phone, so none
// of them says an amount, an address or a note. Many are read later than they come, so they name the day, and only what is about the same day
// says "today".

interface At {
  readonly timeZone: string;
  readonly today: string;
}
const clockOf = (at: string, o: At): string => time(at, o.timeZone);
/** "Thursday, 8:10 am", also on that day: "by today, 8:10 am" would be wrong in the list of tomorrow. */
const moment = (at: string, o: At): string => `${nearDay(dayAt(at, o.timeZone), o.today)}, ${clockOf(at, o)}`;
const people = (n: number): string => (n === 1 ? "One person" : `${n} people`);
const bagsOf = (n: number, coffee: string): string =>
  n === 1 ? `1 bag of ${coffee}` : `${n} bags of ${coffee}`;

export const PLACE_WORDS = {
  counter: "at the counter",
  roaster: "beside the roaster",
  packing: "at the packing table",
  all: "in the shop",
} as const;
export type DevicePlace = keyof typeof PLACE_WORDS;
/** "The tablet at the counter" */
export const theTablet = (place: DevicePlace | null): string =>
  place === null ? "The tablet" : `The tablet ${PLACE_WORDS[place]}`;

const BAG_WRONG: Readonly<Record<string, string>> = {
  torn: "The first one was open or torn.",
  wrong_grind: "The first one had the wrong grind.",
  wrong_coffee: "The first one was another coffee.",
  wants_another: "They wanted another one.",
};
/** Why a batch lost more than usual (roasters 4.5), as it goes on after "Jamie says: ". */
export const LOST_BECAUSE: Readonly<Record<string, string>> = {
  darker: "roasted darker on purpose",
  scale: "the scale was wrong",
  got_away: "it got away",
};

export const teamNotices = {
  // ---- Somebody waits ---------------------------------------------------------------------------

  somebody_is_here: (o: { readonly name: string; readonly what: string }): NoticeWords => ({
    title: `${o.name} is at the counter`,
    body: `${o.what}. Paid.`,
  }),
  nobody_finds_it: (o: { readonly name: string; readonly bags: number }): NoticeWords => ({
    title: `${o.name} is still at the counter`,
    body: `Nobody can find the ${o.bags === 1 ? "bag" : "bags"}.`,
  }),
  closed_door: (o: At & { readonly name: string; readonly opensAt: string }): NoticeWords => ({
    title: `${o.name} stands at your door`,
    body: `Your hours say that you opened at ${clockOf(o.opensAt, o)}.`,
  }),
  /** It takes the place of one that somebody has answered on another device. */
  somebody_has_it: (o: { readonly who: string | null }): NoticeWords => ({
    title: o.who ? `${o.who} has it` : "It is done",
    body: "",
  }),
  set_aside: (o: {
    readonly bags: number;
    readonly coffee: string;
    readonly name: string;
    /** A whole pickup: the hour that we have promised. */
    readonly by?: string;
    /** The rest of the order is roasted on this day. */
    readonly until?: string | null;
    readonly isBox?: boolean;
  }): NoticeWords => ({
    title: `Set aside ${o.bags} ${shortCoffee(o.coffee)} for ${o.name}`,
    body: o.by
      ? `Promised for ${o.by}.`
      : o.until
        ? `Keep it. The rest is roasted on ${weekdayName(o.until)}, ${dateName(o.until)}.`
        : o.isBox
          ? "It goes in a box."
          : "",
  }),
  do_not_hand_over: (o: { readonly coffee: string; readonly roastedOn: string }): NoticeWords => ({
    title: `Do not hand over the ${dateName(o.roastedOn)} ${shortCoffee(o.coffee)}`,
    body: "Take it off the shelf.",
  }),

  // ---- A question, or a button that nobody pressed ----------------------------------------------

  is_it_there: (o: At & { readonly name: string; readonly until: string }): NoticeWords => ({
    title: `Is ${firstName(o.name)}’s bag still there?`,
    body: `We need one tap by ${moment(o.until, o)}.`,
  }),
  did_you_roast: (o: { readonly people: number }): NoticeWords => ({
    title: "Did you roast today?",
    // Not "wait to hear it": whoever has another bag in a later roast hears of both then.
    body: `${people(o.people)} ${o.people === 1 ? "has" : "have"} a bag in it.`,
  }),
  are_they_ready: (o: { readonly people: number }): NoticeWords => ({
    title: `${people(o.people)} ${o.people === 1 ? "waits" : "wait"} for ${o.people === 1 ? "a bag" : "their coffee"}`,
    body: o.people === 1 ? "Is it on the shelf?" : "Are the bags on the shelf?",
  }),
  did_they_leave: (o: { readonly boxes: number }): NoticeWords => ({
    title: o.boxes === 1 ? "A box should have left" : `${o.boxes} boxes should have left`,
    body: `The mail has not scanned ${o.boxes === 1 ? "it" : "them"}.`,
  }),
  no_label_yet: (o: At & { readonly boxes: number; readonly mailAt: string }): NoticeWords => ({
    title: o.boxes === 1 ? "One box has no label yet" : `${o.boxes} boxes have no label yet`,
    body: `The mail comes at ${clockOf(o.mailAt, o)}.`,
  }),

  // ---- The shop and its devices -----------------------------------------------------------------

  tablet_is_silent: (o: { readonly place: DevicePlace | null }): NoticeWords => ({
    title: `${theTablet(o.place)} is off`,
    body: "Until it is back, your phones ring.",
  }),
  nobody_taps: (o: { readonly people: number }): NoticeWords => ({
    title: `${sentence(numberWord(o.people + 1))} people were here, and nobody tapped`,
    body: "They read “Say your name”. Can somebody at the counter hear it ring?",
  }),
  closes_early: (
    o: At & { readonly who: string; readonly closes: string | null; readonly people: number },
  ): NoticeWords => ({
    title: o.closes
      ? `${o.who} closes the shop at ${clockOf(o.closes, o)} today`
      : `${o.who} closes the shop today`,
    body:
      o.people === 0
        ? "Nobody has a bag there."
        : `${people(o.people)} ${o.people === 1 ? "has" : "have"} a bag there.`,
  }),
  is_it_you: (o: { readonly place: DevicePlace | null; readonly device: string }): NoticeWords => ({
    title: `Is it you, ${o.place ? PLACE_WORDS[o.place] : "in the shop"}?`,
    body: `The ${o.device} will show numbers for ${minutesLong(ITS_ME_MINUTES)}.`,
  }),
  go_on_here: (o: { readonly place: DevicePlace | null }): NoticeWords => ({
    title: "Go on here",
    body: `You have opened a page ${o.place ? PLACE_WORDS[o.place] : "in the shop"}. The next step belongs on your own phone.`,
  }),
  open_the_app_once: (o: { readonly shop: string }): NoticeWords => ({
    title: "Open the app once",
    body: `Or this phone hears nothing from ${o.shop} anymore.`,
  }),

  // ---- The work of the next days ----------------------------------------------------------------

  tomorrows_roast: (o: {
    readonly on: string;
    readonly bags: number;
    readonly greenLb: number;
    readonly batches: number | null;
    readonly hours: number | null;
    readonly first: string | null;
  }): NoticeWords => ({
    title: `${weekdayName(o.on)}: ${o.bags > 0 ? `${count(o.bags, "bag")}, ` : ""}${(o.greenLb * 1.1).toFixed(1)} lb green`,
    body: [
      o.batches === null
        ? ""
        : `${sentence(o.batches === 1 ? "one batch" : `${o.batches} batches`)}${o.hours === null ? "" : `, about ${roughHours(o.hours)}`}.`,
      o.first ? `Start with ${shortCoffee(o.first)}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
  }),
  new_order: (
    o: At & { readonly bags: number; readonly coffee: string | null; readonly on: string | null },
  ): NoticeWords => ({
    title: `New order: ${o.coffee ? bagsOf(o.bags, shortCoffee(o.coffee)) : count(o.bags, "bag")}`,
    body: o.on ? `For ${onDay(o.on, o.today)}.` : "From the ready bags.",
  }),
  business_would_like: (
    o: At & { readonly company: string; readonly bags: number; readonly on: string; readonly until: string },
  ): NoticeWords => ({
    title: `${o.company} would like to order`,
    body: `${count(o.bags, "bag")} for ${onDay(o.on, o.today)}. Say yes by ${moment(o.until, o)}.`,
  }),
  business_asks: (o: { readonly company: string }): NoticeWords => ({
    title: `${o.company} asks for your coffee`,
    body: "They wait for an answer.",
  }),
  did_the_cafe_get_it: (o: { readonly company: string }): NoticeWords => ({
    title: `Did ${o.company} get its bag?`,
    body: "Nobody pressed “It went out”.",
  }),
  certificate_ends: (o: At & { readonly company: string; readonly on: string }): NoticeWords => ({
    title: `The resale certificate of ${o.company} ends`,
    body: `On ${dateName(o.on)}.`,
  }),

  // ---- Something happened to a bag, a box or a batch --------------------------------------------

  box_is_back: (o: { readonly name: string }): NoticeWords => ({
    title: `${firstName(o.name)}’s box comes back`,
    body: "USPS could not deliver it. We asked where it goes now.",
  }),
  something_is_wrong: (o: { readonly name: string; readonly what: string }): NoticeWords => ({
    title: `${firstName(o.name)} ${o.what}`,
    body: "What we did stands on the page.",
  }),
  nobody_came: (o: { readonly name: string }): NoticeWords => ({
    title: `Nobody came for ${firstName(o.name)}’s bag`,
    body: `You keep it for ${numberWord(KEEP_AFTER_HOLD_DAYS)} more days.`,
  }),
  bags_wait: (o: { readonly bags: number }): NoticeWords => ({
    title: `${sentence(numberWord(o.bags))} ${o.bags === 1 ? "bag has" : "bags have"} waited for ${daysLong(TELL_SHOP_ON_DAY)}`,
    // Some of them we have written to already, and to some we will.
    body: "We remind everybody before their last day.",
  }),
  wrote_back: (o: { readonly name: string }): NoticeWords => ({
    title: `${firstName(o.name)} wrote back`,
    body: "",
  }),
  batch_lost_more: (o: {
    readonly coffee: string;
    readonly number: number;
    readonly who: string | null;
    readonly because: string | null;
  }): NoticeWords => ({
    title: `${shortCoffee(o.coffee)}, batch ${o.number}, lost more than usual`,
    body: o.because ? `${o.who ?? "Somebody"} says: ${o.because}.` : "Nobody has said why yet.",
  }),

  /** What somebody of the team has changed, for the owner and the manager (rule 27). `who`: a first name, or the place of the tablet. */
  changed: (o: {
    readonly who: string;
    readonly what: string;
    readonly coffee: string | null;
    readonly name: string | null;
    readonly n: number;
    readonly because: string | null;
    /** Of a batch with two weights: "23.4 lb in, 19.7 lb out". */
    readonly was?: string | null;
    readonly is?: string | null;
  }): NoticeWords => {
    const c = o.coffee ? shortCoffee(o.coffee) : "a coffee";
    const person = o.name ? firstName(o.name) : "a customer";
    const say = (title: string, body = ""): NoticeWords => ({ title, body });
    switch (o.what) {
      case "roasted":
        return say(`${people(o.n)} heard: just roasted`, `${o.who} pressed the button.`);
      case "another_bag":
        return say(`${o.who} gave ${person} another bag`, BAG_WRONG[o.because ?? ""] ?? "");
      case "none_left":
        return say(
          `There is no ${c} left for ${person}`,
          o.because === "not_found" ? "Nobody could find the bag." : (BAG_WRONG[o.because ?? ""] ?? ""),
        );
      case "sold_out":
        return say(`${o.who} marked ${c} sold out`);
      case "sold_out_once":
        return say(`${o.who} marked ${c} sold out for one roast`, "For the next one it is there again.");
      case "on_sale":
        return say(`${o.who} put ${c} on sale again`);
      case "ready_bags":
        return say(
          o.n === 0
            ? `${o.who} took the ready bags of ${c} off your page`
            : `${o.who} put ${count(o.n, "bag")} of ${c} on your page`,
        );
      case "ready_bags_over":
        return say(`The ready bags of ${c} came off your page`, `They are older than ${daysLong(o.n)}.`);
      case "got_away":
        return say(`${c}, batch ${o.n}, got away`, `${o.who} said so. None of it is packed.`);
      case "weight":
        return say(
          `${o.who} corrected a weight`,
          `${c}, batch ${o.n}${o.was && o.is ? `: ${o.is}. Before that it said ${o.was}.` : "."}`,
        );
      case "green_arrived":
        return say(`${o.who} says that ${c} has arrived`, "The price is still missing.");
      case "code_was_wrong":
        return say(
          `The code for ${person}’s bag was wrong`,
          "It was handed over while the tablet had no signal.",
        );
      case "orders_on_again":
        return say("Orders are on again", "The pause is over.");
      case "invite_over":
        return say(`The invite for ${o.name ?? "somebody"} has ended`, "Nobody opened it in time.");
      default:
        return say(`${o.who} changed something`);
    }
  },

  // ---- Weeks, money and dates -------------------------------------------------------------------

  week_is_ready: (o: { readonly things: number }): NoticeWords => ({
    title: "Your week is ready",
    body:
      o.things === 0
        ? "Nothing to do."
        : `With ${numberWord(o.things)} ${o.things === 1 ? "thing" : "things"} to do.`,
  }),
  month_is_ready: (o: { readonly month: string }): NoticeWords => ({
    title: `Your ${o.month} is ready`,
    body: "",
  }),
  order_green: (o: At & { readonly name: string; readonly by: string }): NoticeWords => ({
    title: `Order ${shortCoffee(o.name)} by ${weekdayName(o.by)}, ${dateName(o.by)}`,
    body: "Then it is there before the last bag is empty.",
  }),
  tax_is_due: (o: At & { readonly on: string; readonly what: "sales" | "income" }): NoticeWords => ({
    title: `${o.what === "sales" ? "Sales tax" : "Income tax"} is due on ${dateName(o.on)}`,
    body: "",
  }),
  bank_gets_low: (o: At & { readonly on: string }): NoticeWords => ({
    title: `The bank gets low on ${dateName(o.on)}`,
    body: "Plan ahead shows why.",
  }),
  invoice_came: (): NoticeWords => ({ title: "An invoice came by email", body: "It waits for a yes." }),
  payout_leaves: (): NoticeWords => ({ title: "A payout is on its way", body: "" }),
  payout_came_back: (): NoticeWords => ({
    title: "A payout came back from the bank",
    body: "Look at the bank account, and we send it again.",
  }),
  tax_form: (): NoticeWords => ({ title: "Your tax form is ready", body: "" }),

  // ---- The team, and what would stop orders -----------------------------------------------------

  asks_to_join: (o: { readonly name: string }): NoticeWords => ({
    title: `${o.name} asks to join`,
    body: "",
  }),
  wants_an_invite: (o: { readonly email: string }): NoticeWords => ({
    title: `${o.email} asks for a new invite`,
    body: "The old one has ended.",
  }),
  joined: (o: { readonly name: string }): NoticeWords => ({
    title: `${firstName(o.name)} joined the team`,
    body: "",
  }),
  license_ends: (o: At & { readonly on: string }): NoticeWords => ({
    title: `Your food license ends on ${dateName(o.on)}`,
    body: "Send us the new one.",
  }),
  goal_missed: (): NoticeWords => ({
    title: "One goal of your scorecard is missed",
    body: "The page says which one.",
  }),
  fee_changes: (o: At & { readonly on: string; readonly goesDown: boolean }): NoticeWords => ({
    title: `Your fees ${o.goesDown ? "go down" : "change"} on ${dateName(o.on)}`,
    body: "",
  }),
  still_paused: (o: { readonly days: number }): NoticeWords => ({
    title: `Orders have been paused for ${daysLong(o.days)}`,
    body: "",
  }),
  orders_are_off: (o: { readonly because: string }): NoticeWords => ({
    title: "No new orders right now",
    body: `${o.because} Paid orders go on.`,
  }),
  orders_go_on: (): NoticeWords => ({ title: "Orders are on again", body: "" }),
  labels_are_there: (o: At & { readonly since: string }): NoticeWords => ({
    title: "Your labels are there now",
    body: `They did not work at ${clockOf(o.since, o)}.`,
  }),

  // ---- Our answers ------------------------------------------------------------------------------

  you_are_open: (): NoticeWords => ({ title: "You are open", body: "Your page is public." }),
  not_open_yet: (): NoticeWords => ({ title: "One thing has to change before you open", body: "" }),
  license_is_fine: (): NoticeWords => ({ title: "Your new license is fine", body: "" }),
  looked_again: (o: { readonly name: string }): NoticeWords => ({
    title: `We looked at ${firstName(o.name)}’s bag again`,
    body: "",
  }),
  we_answered: (): NoticeWords => ({ title: "We answered your question", body: "" }),
} as const satisfies Record<string, (o: never) => NoticeWords>;

/** "about 2½ hours": in half hours, because nobody roasts by the minute. */
export function roughHours(hours: number): string {
  const halves = Math.max(1, Math.round(hours * 2));
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  if (whole === 0) return "half an hour";
  return whole === 1 && !half ? "an hour" : `${whole}${half ? "½" : ""} hours`;
}
