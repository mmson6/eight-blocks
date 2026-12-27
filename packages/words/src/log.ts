import {
  count,
  list,
  monthDay,
  monthDayYear,
  percent,
  phoneNumber,
  sentence,
  stateName,
  taxPercent,
  usd,
} from "./base";
import { cityRuleSays } from "./cities";
import { ratesShort } from "./shops";

// What one of us did, as a sentence (Web 10.17, and the history on 10.8). The log holds a word, ids and numbers.

export interface LogLineLike {
  readonly what: string;
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
}

const PLANS: Readonly<Record<string, string>> = {
  partner: "Early partner",
  standard: "Standard",
  friend_trial: "Trial, free",
};
export const planInWords = (code: unknown): string =>
  PLANS[String(code)] ?? sentence(String(code).replaceAll("_", " "));
const WHO_CAN: Readonly<Record<string, string>> = {
  everything: "may do everything",
  answer_customers: "answers customers",
};
/** The fields of a listing, in the words of its form. */
const FIELDS: Readonly<Record<string, string>> = {
  name: "name",
  street: "street",
  town: "town",
  postalCode: "ZIP code",
  area: "part of the city",
  phone: "phone",
  website: "website",
  instagram: "Instagram",
  contactEmail: "public email",
  hours: "hours",
  prices: "prices",
  freeShippingFrom: "free shipping",
  sellsOnline: "what it sells online",
  pickup: "pickup",
  roastNote: "roast days",
  sourceNote: "our source",
  ourNote: "our note",
};
const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
const cents = (value: unknown): string => (typeof value === "number" ? usd(value) : "");
const comma = (...parts: readonly (string | null | undefined | false)[]): string =>
  parts.filter(Boolean).join(", ");
const until = (day: unknown): string => (day ? ` until ${monthDayYear(text(day))}` : "");

/** What can be switched off, as its line on 10.22 is called. */
export const SWITCHES = {
  take_orders: "Take new orders",
  take_payments: "Take card payments",
  send_payouts: "Send Friday’s payouts",
  send_messages: "Send emails and notices",
  first_order_discount: "First-order discount",
} as const;

/** What a line of the log is about: "Tall Grass Roasters", "EB-1042", "Sales tax, Evanston". */
export function logAbout(o: {
  readonly kind: string;
  readonly id: string;
  readonly name: string | null;
}): string {
  const byName = o.name ?? sentence(o.id.replaceAll(/[-_]/g, " "));
  switch (o.kind) {
    case "order":
      return o.id;
    case "customer":
      return o.name ?? "An account that is gone";
    case "batch":
      return `A stopped roast${o.name ? `, ${o.name}` : ""}`;
    case "dispute":
      return `A dispute${o.name ? `, ${o.name}` : ""}`;
    case "box":
      return `A lost box, ${o.id}`;
    case "plan":
      return `Fee plan ${byName}`;
    case "discount":
      return o.id === "points" ? "Points" : "First-order discount";
    case "agreement":
      return "The agreement";
    case "terms":
      return "Terms and privacy";
    case "tax_rate":
      return `Sales tax, ${o.name ?? o.id.split("/").at(-1)}`;
    case "market":
      return o.id === "mail" ? "Days without mail" : byName;
    case "books":
      return `The books of ${monthDay(o.id)}`;
    case "answer":
      return "Ready answers";
    case "switch":
      return (
        SWITCHES[o.id as keyof typeof SWITCHES] ??
        (o.id === "banner" ? "Message on every page" : "Oldest app version")
      );
    default:
      return byName;
  }
}

/** "20 / 10 / 0": a first order, every one after, and their own customers. */
const ratesOf = (r: Readonly<Record<string, unknown>>): string =>
  ratesShort({ first: Number(r.first ?? 0), repeat: Number(r.repeat ?? 0), own: Number(r.own ?? 0) });

/** "fee plan set to Early partner, Apr 19 to Oct 18". It follows the name of what it is about, so it begins small. */
export function didWhat({ what, before, after }: LogLineLike): string {
  const a = after ?? {};
  const b = before ?? {};
  switch (what) {
    case "opening_yes":
      return "we said yes, it opens on its day";
    case "opening_no":
      return "something has to change before it opens";
    case "license_yes":
      return `license checked${a.validUntil ? `, holds${until(a.validUntil)}` : ""}`;
    case "license_no":
      return "license not taken";
    case "plan_set":
      return `fee plan set to ${comma(
        planInWords(a.plan),
        a.from ? `from ${monthDay(text(a.from))}${a.until ? ` to ${monthDay(text(a.until))}` : ""}` : null,
      )}`;
    case "orders_held":
      return "new orders stopped";
    case "orders_released":
      return "new orders again";
    case "shop_closed":
      return a.atOnce ? "ended at once" : `we gave notice, last day ${monthDay(text(a.lastOrderOn))}`;
    case "shop_stays":
      return "we took our notice back";
    case "shop_back":
      return "came back, with its page";
    case "page_freed":
      return "page taken back, it is nobody’s again";
    case "looked_at_numbers":
      return "looked at its numbers";
    case "prepared":
      return `we were there on ${monthDay(text(a.visitedOn))} and type it in`;
    case "prepared_sent":
      return comma(`sent to ${text(a.person)} to check`, text(a.to));
    case "prepared_deleted":
      return "what we had typed in is deleted";

    case "listing_added":
      if (typeof a.added === "number") return `${count(a.added, "listing")} brought in from a file`;
      return a.putBack ? "listing put back" : `listing added${a.isChecked === false ? " as a draft" : ""}`;
    case "listing_changed": {
      if ("photo" in a) return a.photo ? "photo added" : "photo taken away";
      const changed = Object.keys(a).filter((k) => k !== "checkedOn");
      const compared = a.checkedOn ? "compared with its website" : null;
      if (changed.length === 0) return compared ?? "saved";
      return comma(`changed ${list(changed.map((k) => FIELDS[k] ?? k))}`, compared);
    }
    case "listing_removed":
      return "listing taken down";
    case "contacted":
      return (
        {
          email: "we wrote an email",
          call: "we called",
          visit: "we came by",
          instagram: "we wrote on Instagram",
        }[text(a.how)] ?? "contacted"
      );
    case "claim_yes":
      return comma("claim approved", text(a.person));
    case "claim_no":
      return comma("claim refused", text(a.person));
    case "change_yes":
    case "change_no": {
      const [field = "", value] = Object.entries(a)[0] ?? [];
      const shown = field === "phone" ? phoneNumber(text(value)) : text(value);
      return `new ${field === "phone" ? "phone number" : field} ${what === "change_yes" ? "checked" : "not taken"}: ${shown}`;
    }
    case "suggestion_yes":
      return "somebody missed it, and it was there already";
    case "suggestion_no":
      return "not taken into the directory";
    case "report_done":
      return "a report about its page settled";
    case "concern_done":
      return "a concern settled";

    case "refunded":
      return comma("refunded", cents(a.cents));
    case "refund_other_way":
      return comma("paid another way", cents(a.cents));
    case "report_decided":
      return "a problem decided";
    case "disagreement_settled":
      return a.shopWasRight ? comma("the shop was right", cents(a.cents)) : "the shop was not right";
    case "called":
      return "a call noted";
    case "batch_told":
      return "told everybody who has a bag of the roast";
    case "batch_reopened":
      return "roast back on sale";
    case "batch_closed":
      return "stopped roast closed";
    case "dispute_answered":
      return comma("answered the bank", cents(a.cents));
    case "dispute_accepted":
      return comma("accepted what the bank says", cents(a.cents));
    case "dispute_cost":
      return a.on === "roastery"
        ? comma("the shop carries the lost case", cents(a.cents))
        : "we carry the lost case";
    case "box_claimed":
      return comma("claimed from USPS", cents(a.cents));
    case "box_answered":
      return a.cents ? comma("USPS paid", cents(a.cents)) : "USPS said no";
    case "points":
      return Number(a.points) < 0
        ? `${text(-Number(a.points))} points taken`
        : `${text(a.points)} points given`;
    case "accounts_joined":
      return "two accounts joined";
    case "signed_out":
      return "signed out everywhere";
    case "data_sent":
      return "a copy of their data sent";
    case "account_deleted":
      return "account deleted";
    case "account_stopped":
      return "account stopped";
    case "account_resumed":
      return "account may order again";

    case "plan_added":
      return `new plan, ${comma(
        `${percent(Number(a.first ?? 0))} on a first order`,
        `${percent(Number(a.repeat ?? 0))} on repeat orders`,
        `${percent(Number(a.own ?? 0))} on their own customers`,
      )}`;
    case "plan_changed": {
      if (a.takenBack) return `the higher fee does not come: ${ratesOf(b)} taken back`;
      if (a.deleted) return "plan deleted, nobody ever had it";
      const isSame = a.first === b.first && a.repeat === b.repeat && a.own === b.own;
      return comma(
        a.name !== b.name && `renamed to ${text(a.name)}`,
        !isSame && `${ratesOf(b)} becomes ${ratesOf(a)}`,
        !isSame && a.from ? `from ${monthDay(text(a.from))}` : null,
        !isSame && typeof a.told === "number" && a.told > 0 && `${count(a.told, "shop")} told`,
      );
    }
    case "discount":
      if (a.active === false) return "turned off";
      return comma(
        b.amountCents
          ? a.amountCents === b.amountCents
            ? null
            : `now ${cents(a.amountCents)}`
          : `turned on, ${cents(a.amountCents)}`,
        a.from ? `from ${monthDay(text(a.from))}` : null,
        a.until ? `until ${monthDay(text(a.until))}` : "with no last day",
      );
    case "points_rules": {
      if (a.takenBack) return "the new rules do not come, taken back";
      const each = (p: typeof a) => count(Number(p.perDollar), "point");
      return comma(
        a.perDollar !== b.perDollar && `${each(b)} for each dollar becomes ${each(a)}`,
        a.forADollar !== b.forADollar && `${text(b.forADollar)} for a dollar becomes ${text(a.forADollar)}`,
        a.months !== b.months && `they end after ${text(a.months)} months, not ${text(b.months)}`,
        a.alsoWithoutFee !== b.alsoWithoutFee &&
          (a.alsoWithoutFee ? "also where we earn nothing" : "none where we earn nothing"),
        a.alsoWithDiscount !== b.alsoWithDiscount &&
          (a.alsoWithDiscount ? "also with a discount" : "none with a discount"),
        a.forAFriend !== b.forAFriend && `${text(b.forAFriend)} for a friend becomes ${text(a.forAFriend)}`,
        `from ${monthDay(text(a.startsOn))}`,
        Number(a.told) > 0 && `${count(Number(a.told), "person", "people")} told`,
      );
    }
    case "agreement_added":
      if (a.takenBack) return "the new version does not come, taken back";
      return `new version${a.startsOn ? `, counts from ${monthDayYear(text(a.startsOn))}` : ""}`;
    case "city_added":
      return "city added";
    case "city_announced":
      return a.on ? "everybody reads “Opening soon”" : "no longer announced";
    case "city_changed": {
      if (a.rule) {
        const now = cityRuleSays(text(a.rule), Number(a.value));
        return `“${now.name.replaceAll(/[“”]/g, "")}” was ${cityRuleSays(text(b.rule), Number(b.value)).says}, now ${now.says}`;
      }
      return comma(
        a.name !== undefined && `called ${text(a.name)}`,
        (a.city ?? a.region ?? a.postalCode) !== undefined && "another middle",
        Array.isArray(a.shipsTo) && `ships to ${list(a.shipsTo.map((r) => stateName(text(r))))}`,
        a.taxFiledBy !== undefined &&
          (a.taxFiledBy === "eightblocks" ? "we file the sales tax" : "the shops file the sales tax"),
      );
    }
    case "city_opened":
      return comma(
        "open for everybody",
        Number(a.told) > 0 && `${count(Number(a.told), "person", "people")} told`,
      );
    case "terms_change":
      if (a.takenBack) return "the change does not come, taken back";
      return comma(`new from ${monthDay(text(a.startsOn))}`, `${count(Number(a.told ?? 0), "letter")} sent`);
    case "tax_rate":
      return a.checked
        ? "looked up, still the same"
        : comma(
            `coffee ${taxPercent(Number(a.groceries ?? 0))}`,
            `everything else ${taxPercent(Number(a.general ?? 0))}`,
            `from ${monthDay(text(a.validFrom))}`,
          );
    case "holidays":
      return a.removed
        ? `${monthDay(text(a.removed))} has mail after all`
        : `${count(Array.isArray(a.days) ? a.days.length : 0, "day")} without mail typed in`;
    case "day_excused":
      return `${monthDay(text(a.day))} counts for no scorecard, ${a.why === "storm" ? "a storm" : "our servers were down"}`;
    case "day_counts":
      return `${monthDay(text(b.day))} counts for the scorecards again`;
    case "switch":
      if (a.words) return `now says “${text(a.words)}”`;
      if (a.version) return `now ${text(a.version)}`;
      return a.on ? "switched on" : "switched off";
    case "books_settled":
      return comma(
        "explained",
        a.booked === true &&
          `${cents(Math.abs(Number(a.cents ?? 0)))} booked as our own ${Number(a.cents) < 0 ? "cost" : "gain"}`,
      );
    case "staff_added":
      return comma("added", WHO_CAN[text(a.can)]);
    case "staff_changed":
      return a.can && a.can !== b.can ? (WHO_CAN[text(a.can)] ?? "changed") : "changed";
    case "staff_removed":
      return "taken off the list";
    case "passkey":
      return a.forgotten ? "passkey forgotten" : a.added ? "passkey added" : "passkey removed";
    case "answer_saved":
      return a.deleted ? "ready answer deleted" : `ready answer saved${a.about ? `: ${text(a.about)}` : ""}`;
    default:
      return what.replaceAll("_", " ");
  }
}
