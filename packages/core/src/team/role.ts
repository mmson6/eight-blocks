export type TeamRole = "owner" | "manager" | "staff" | "accountant";

export const LEADS: readonly TeamRole[] = ["owner", "manager"];
/** Whoever hands bags over. An accountant reads the books and sees nobody. */
export const COUNTER: readonly TeamRole[] = [...LEADS, "staff"];

/**
 * Who may come through which door of a shop (packages/contracts/src/endpoint.ts). The server asks here at each call, and a page gets the same
 * answers as `can`: it asks for the door of the call behind its button, and never for a role.
 */
export interface TeamCan {
  readonly staff: boolean;
  readonly manager: boolean;
  readonly owner: boolean;
  readonly numbers: boolean;
}
export const canAs = (role: TeamRole): TeamCan => ({
  staff: COUNTER.includes(role),
  manager: LEADS.includes(role),
  owner: role === "owner",
  numbers: [...LEADS, "accountant"].includes(role),
});

/** Of the staff only whoever an owner lets writes to a customer. */
export const mayWriteAs = (role: TeamRole, answersCustomers: boolean): boolean =>
  LEADS.includes(role) || answersCustomers;
