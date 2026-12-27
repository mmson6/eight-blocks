import type { OurMenu } from "@eightblocks/contracts";

// The menu of our own pages (Web 10.19). Whoever answers customers sees all of it, and the server says no where a rule or
// money is changed.

export type OurEntry =
  | "Overview"
  | "How it goes"
  | "Orders"
  | "Problems"
  | "Messages"
  | "Customers"
  | "Businesses"
  | "Roasteries"
  | "Listings"
  | "Listing activity"
  | "Fees"
  | "Discounts and points"
  | "Money"
  | "Cities"
  | "Staff and log"
  | "Switches";

type Line = readonly [name: OurEntry, to: string, count?: number];
export const oursMenu = ({ counts }: Pick<OurMenu, "counts">): readonly (readonly Line[])[] => [
  [
    ["Overview", ""],
    ["How it goes", "numbers"],
    ["Orders", "orders"],
    ["Problems", "problems", counts.problems],
    ["Messages", "messages", counts.messages],
    ["Customers", "customers"],
    ["Businesses", "businesses", counts.businesses],
  ],
  [
    ["Roasteries", "roasteries", counts.roasteries],
    ["Listings", "listings", counts.listings],
    ["Listing activity", "activity"],
  ],
  [
    ["Fees", "fees"],
    ["Discounts and points", "discounts"],
    ["Money", "money"],
    ["Cities", "cities"],
    ["Staff and log", "staff"],
    ["Switches", "switches"],
  ],
];
