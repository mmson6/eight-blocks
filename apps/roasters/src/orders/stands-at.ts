import type { ShopOrder } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Shade } from "../kit/parts";

export interface StandLine {
  readonly icon:
    | "check"
    | "clock"
    | "flame"
    | "truck"
    | "orders"
    | "info"
    | "undo"
    | "pen"
    | "warning"
    | "gift"
    | "talk"
    | "people"
    | "repeat";
  readonly shade?: Shade;
  readonly title: string;
  readonly sub?: string | undefined;
}
/** For whoever may see money. It went back to the customer, and the shop is paid all the same. */
const isOnUs = (o: Pick<ShopOrder, "money">): boolean => o.money !== null && o.money.receiveCents > 0;

/** Where an order stands, in one or two lines: the first thing on its page (roasters 3.9, 3.13, 3.16). */
export function standsAt(o: ShopOrder, zone: string): readonly StandLine[] {
  const day = (on: string) => w.day(on, o.today);
  const at = (moment: string) => w.dayAndTime(moment, zone, o.today);
  const first = w.decides(o);
  const isOver = ["cancelled", "refunded"].includes(o.status);
  const instead = w.theyGet(o);
  if (w.isAllStopped(o.items) && !isOver && !instead)
    return [
      {
        icon: "warning",
        shade: "red",
        title: "Its roast was stopped",
        sub: `${["fulfilled", "shipped"].includes(o.status) ? "" : "Nobody hands it over or mails it. "}${w.wantsForIt(o)}`,
      },
    ];
  if (o.asks && o.asks.chosen === null)
    return [
      ...(o.asks.kind === "returned" ? (o.box?.status === "returned" ? cameBack(o) : comingBack(o)) : []),
      {
        icon: "talk",
        shade: "amber",
        title:
          o.asks.kind === "returned"
            ? `We asked ${first}: a new address, or pick it up here`
            : `We asked ${first} what to do`,
        sub: `Until ${w.deadline(o.asks.answerBy, zone, o.today)}. ${w.ifSilent(o.asks)}`,
      },
    ];
  switch (o.status) {
    case "placed":
    case "scheduled": {
      if (o.gift?.waits)
        return [
          {
            icon: "gift",
            shade: "amber",
            title: "A gift that waits for an address",
            sub: `It is in the next roast once ${w.firstName(o.gift.to)} says where it goes`,
          },
        ];
      if (!o.roastOn)
        return [
          {
            icon: "orders",
            title:
              o.get === "pickup" ? "From the bags that are ready" : "From the bags that are ready, by mail",
            sub: o.get === "pickup" ? "Set it aside" : (leaves(o) ?? "It goes out today"),
          },
        ];
      const isLate = o.roastOn < o.today;
      return [
        {
          icon: "flame",
          ...(isLate ? { shade: "amber" as const } : {}),
          title: isLate
            ? `It should have been roasted ${day(o.roastOn)}`
            : `Roasts ${w.whenAndDate(o.roastOn, o.today)}`,
          sub:
            o.get === "pickup"
              ? o.pickupFrom
                ? `${o.pickupFrom < o.now ? "Promised for" : "Ready"} ${at(o.pickupFrom)}`
                : undefined
              : leaves(o),
        },
        ...(o.status === "placed" && !isLate
          ? [
              {
                icon: "pen" as const,
                title: `${first} can still change it`,
                sub: "Until orders for this roast close",
              },
            ]
          : []),
      ];
    }
    case "roasted":
      if (o.box?.status === "returned") return cameBack(o);
      return [
        {
          icon: "flame",
          title: o.roastedOn ? `Roasted ${day(o.roastedOn)}` : "Roasted",
          sub:
            o.get === "pickup"
              ? "Not on the shelf yet"
              : o.box
                ? o.box.printedAt
                  ? "Its label is printed, and USPS has not scanned it"
                  : "Its label is on the way"
                : (leaves(o) ?? "It has no label yet"),
        },
      ];
    case "ready":
      return [
        {
          icon: "orders",
          title: o.holdUntil ? `On the shelf until ${day(o.holdUntil)}` : "On the shelf",
          sub: o.readyAt ? `Since ${at(o.readyAt)}` : undefined,
        },
      ];
    case "shipped": {
      if (w.comesBack(o)) return comingBack(o);
      const late = w.lateBox(o);
      return [
        {
          icon: "truck",
          title: late
            ? late.now
              ? `Late. It arrives ${w.day(late.now, o.today)} now`
              : `${w.daysLate(late.days)}${instead ? "" : ". We look for it"}`
            : o.arrives
              ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}`
              : "On its way",
          sub: o.box?.news ? `USPS: ${o.box.news}` : "USPS has it",
        },
        // If the first one still turns up, it is theirs, too.
        ...(instead ? [{ icon: "repeat" as const, title: instead, sub: "You are paid for this one" }] : []),
      ];
    }
    case "fulfilled": {
      const last = o.history.findLast((h) => ["handed_over", "got_it", "delivered"].includes(h.what));
      const has = w.whoHasIt(o);
      if (has)
        return [
          {
            icon: has === "nobody" ? "truck" : "people",
            shade: "amber",
            title:
              has === "nobody"
                ? `USPS says it is there, and ${first} does not have it`
                : "Somebody else picked it up",
            sub: instead ?? w.WHY_NOBODYS.money_back,
          },
        ];
      if (instead && !last) return [{ icon: "repeat", title: instead, sub: "This one stays with you" }];
      return [
        {
          icon: "check",
          shade: "green",
          title:
            o.get === "pickup"
              ? `${first} picked it up${last ? ` ${w.dayAt(last.at, zone) === o.today ? `at ${w.time(last.at, zone)}` : at(last.at)}` : ""}`
              : `Delivered${last ? ` ${at(last.at)}` : ""}`,
          sub: last && last.what !== "delivered" ? w.handedBy(last, first) : undefined,
        },
      ];
    }
    case "expired": {
      const paid = o.replaces ? "" : "You are paid. ";
      return [
        {
          icon: "clock",
          shade: "amber",
          title:
            o.keptUntil && o.keptUntil >= o.today
              ? `Nobody came. Keep it until ${day(o.keptUntil)}`
              : "Nobody came. It is yours now",
          sub: o.can.includes("hand_over")
            ? `${paid}${first} can still come, or pay to have it mailed`
            : `${paid}This order is over`,
        },
      ];
    }
    case "cancelled":
      return [{ icon: "undo", title: "Cancelled", sub: "You have nothing to do" }];
    case "refunded":
      return [
        {
          icon: "undo",
          title: "The money went back",
          sub: isOnUs(o) ? "That is on us. You are paid all the same" : "This order is over",
        },
      ];
    default:
      return [];
  }
}
const leaves = (o: ShopOrder): string | undefined =>
  o.leavesOn ? w.boxLeaves(o.leavesOn, o.today) : undefined;
const comingBack = (o: ShopOrder): readonly StandLine[] => [
  {
    icon: "truck",
    title: "On its way back to you",
    sub: o.box?.news ? `USPS: ${o.box.news}` : "USPS has it",
  },
];
function cameBack(o: ShopOrder): readonly StandLine[] {
  const chosen = o.asks?.kind === "returned" ? o.asks.chosen : null;
  return [
    {
      icon: "truck",
      shade: "amber",
      title:
        chosen === "ship"
          ? "The box came back, and goes out again"
          : chosen === "pick_up" || o.get === "pickup"
            ? `The box came back, and waits here for ${w.decides(o)}`
            : "The box came back",
      sub: `${o.box?.news ? `USPS: ${o.box.news}. ` : ""}${chosen === "ship" ? "The new postage is paid. " : ""}It costs you nothing`,
    },
  ];
}
