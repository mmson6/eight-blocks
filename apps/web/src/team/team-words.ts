import type { TeamPerson } from "@eightblocks/contracts";

// Who may do what, in the words of the pages (docs/OWNERS.md, part 6). The server decides, these only explain.

export type TeamRole = TeamPerson["role"];

export const ROLES: readonly {
  readonly value: TeamRole;
  readonly name: string;
  /** In the table. */
  readonly short: string;
  /** Beside the choice. */
  readonly long: string;
}[] = [
  {
    value: "staff",
    name: "Staff",
    short: "today, roast plan, orders",
    long: "Today, roast plan, orders, bags ready now, mark sold out. No prices, no money",
  },
  {
    value: "manager",
    name: "Manager",
    short: "coffees, prices, roast days, the page, numbers, payouts",
    long: "Also coffees, prices, roast days, the page, numbers, and payouts. Not the team, the bank, or leaving",
  },
  {
    value: "accountant",
    name: "Accountant",
    short: "numbers, costs, tax. Changes nothing",
    long: "Looks at numbers, costs, receipts, tax. No customers, changes nothing",
  },
  {
    value: "owner",
    name: "Owner",
    short: "everything, including payouts",
    long: "Everything, payouts too. A roastery always has at least one",
  },
];
export const roleOf = (role: TeamRole) => ROLES.find((r) => r.value === role) ?? ROLES[0];

/** On the page behind an invite: what somebody will see, and what not. */
export const INVITED_AS: Readonly<Record<TeamRole, string>> = {
  staff: "as staff. You will see Today, the roast plan and orders. You will not see payouts or bank details.",
  manager:
    "as a manager. You will see and change coffees, prices, roast days and the page, and see the numbers and payouts. You will not see the team or change the bank.",
  accountant:
    "as an accountant. You will see numbers, costs, receipts and tax. You will not see customers, and nothing changes by looking.",
  owner: "as an owner. You will see and change everything, payouts and the team too.",
};
