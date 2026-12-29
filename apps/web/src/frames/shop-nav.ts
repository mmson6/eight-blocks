import type { Work } from "@eightblocks/contracts";

// The menu of a shop, by what this person may do there (docs/OWNERS.md, part 6). A page checks it once more.

export type ShopEntry =
  | "Today"
  | "Roast plan"
  | "Orders"
  | "Problems"
  | "Coffees"
  | "Your page"
  | "Turn on orders"
  | "Roast days"
  | "Pickup and shipping"
  | "QR and links"
  | "Review"
  | "Plan ahead"
  | "Costs"
  | "Tax"
  | "Payouts"
  | "Team"
  | "Alerts"
  | "Customers"
  | "Announce"
  | "Scorecard"
  | "Wholesale";

export interface MenuGroup {
  readonly name: "Work" | "Shop" | "Business" | "People" | "You";
  /** `to` is inside the shop: "" is Today. */
  readonly lines: readonly { readonly name: ShopEntry; readonly to: string; readonly count?: number }[];
}

const PAGE: Record<Exclude<ShopEntry, "Problems">, string> = {
  Today: "",
  "Roast plan": "roasts",
  Orders: "orders",
  Coffees: "coffees",
  "Your page": "page",
  "Turn on orders": "open",
  "Roast days": "days",
  "Pickup and shipping": "pickup",
  "QR and links": "links",
  Review: "review",
  "Plan ahead": "ahead",
  Costs: "costs",
  Tax: "tax",
  Payouts: "payouts",
  Team: "team",
  // The same page. Whoever is not an owner finds only their own alerts there.
  Alerts: "team",
  Customers: "customers",
  Announce: "news",
  Scorecard: "scorecard",
  Wholesale: "wholesale",
};
const group = (
  name: MenuGroup["name"],
  entries: readonly (Exclude<ShopEntry, "Problems"> | false)[],
): MenuGroup => ({
  name,
  lines: entries.flatMap((e) => (e ? [{ name: e, to: PAGE[e] }] : [])),
});

export function menuOf(work: Work): readonly MenuGroup[] {
  const { role } = work;
  const numbers = ["Review", "Plan ahead", "Costs", "Tax"] as const;
  if (role === "accountant") {
    const books = group("Business", [...numbers, "Payouts"]);
    const invoices = { name: "Wholesale" as const, to: "wholesale/invoices" };
    return [{ ...books, lines: [...books.lines, ...(work.wholesale.on ? [invoices] : [])] }];
  }
  const lead = role !== "staff";
  const business = lead ? numbers : work.seesReview ? (["Review"] as const) : [];
  const you = group("You", [role === "owner" ? "Team" : "Alerts"]);
  if (work.status === "page_only") {
    const shop = group("Shop", ["Your page", lead && "Turn on orders"]);
    // Its first page is the one that says what the page does for them (Web 6.19).
    const lines = shop.lines.map((l) => (l.name === "Your page" ? { ...l, to: "" } : l));
    return filled([{ ...shop, lines }, group("Business", business), you]);
  }
  // One of us types it in (Web 10.23): only what stands in our list.
  if (work.weType) return [group("Shop", ["Coffees", "Your page", "Roast days", "Pickup and shipping"])];
  if (work.status === "onboarding") {
    const tools = [
      "Turn on orders",
      "Coffees",
      "Your page",
      "Roast days",
      "Pickup and shipping",
      "QR and links",
    ] as const;
    return filled([group("Shop", lead ? tools : ["Your page", "Coffees"]), group("Business", business), you]);
  }
  const day = group("Work", ["Today", "Roast plan", "Orders"]);
  return filled([
    {
      ...day,
      lines: [
        ...day.lines,
        { name: "Problems", to: "problems", ...(work.waiting > 0 ? { count: work.waiting } : {}) },
      ],
    },
    group("Shop", [
      "Coffees",
      ...(lead ? (["Your page", "Roast days", "Pickup and shipping", "QR and links"] as const) : []),
    ]),
    group("Business", [...business, lead && "Payouts"]),
    {
      name: "People",
      lines: [
        ...group("People", lead ? ["Customers", "Announce", "Scorecard"] : []).lines,
        // Whoever only works there packs the bags. The rest of it is for whoever leads.
        ...(lead || work.wholesale.on
          ? [
              {
                name: "Wholesale" as const,
                to: lead ? "wholesale" : "wholesale/week",
                ...(lead && work.wholesale.asks > 0 ? { count: work.wholesale.asks } : {}),
              },
            ]
          : []),
      ],
    },
    you,
  ]);
}
const filled = (groups: readonly MenuGroup[]) => groups.filter((g) => g.lines.length > 0);

type Tab = readonly [name: string, to: string];
const TABS: Partial<Record<ShopEntry, readonly Tab[]>> = {
  Review: [
    ["Week", "review"],
    ["So far", "review/now"],
    ["Month", "review/month"],
    ["Sales", "review/sales"],
    ["Left per bag", "review/bags"],
    ["Customers", "review/customers"],
    ["Eight Blocks", "review/eightblocks"],
    ["Goal", "review/goal"],
  ],
  "Plan ahead": [
    ["Overview", "ahead"],
    ["Roasting", "ahead/roasting"],
    ["Green coffee", "ahead/green"],
    ["Cash", "ahead/cash"],
    ["What if", "ahead/what-if"],
    ["Seasons", "ahead/seasons"],
  ],
  Costs: [
    ["This month", "costs"],
    ["Regular costs", "costs/regular"],
  ],
  Tax: [
    ["Sales tax", "tax"],
    ["Income tax", "tax/income"],
    ["For the accountant", "tax/year"],
  ],
};
export const tabsOf = (entry: ShopEntry): readonly Tab[] => TABS[entry] ?? [];
