import type { TeamRole } from "@eightblocks/core";
import type { RoasteryMemberTable } from "./schema";

type MemberRole = RoasteryMemberTable["role"];

/** A tablet of the shop is on its team, and it is nobody (docs/decisions/0039). Wherever people are listed, it is left out. */
export const isPerson = <M extends { readonly role: MemberRole }>(
  m: M,
): m is M & { readonly role: TeamRole } => m.role !== "device";
/** What it can do: as much as staff. */
export const roleFor = (role: MemberRole): TeamRole => (role === "device" ? "staff" : role);
