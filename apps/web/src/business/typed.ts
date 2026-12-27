import type { CompanyInput } from "@eightblocks/contracts";
import type { TypedAddress } from "../checkout/address-fields";

// What somebody typed to open a business account (Web 13.9), while they sign in. It stays in this tab, and goes with the account.

export interface BusinessTyped {
  readonly name: string;
  readonly kind: CompanyInput["kind"];
  readonly drinkers: string;
  readonly sellsItOn: boolean;
  readonly address: TypedAddress;
}
const KEY = "eightblocks:business";

export function keepBusiness(typed: BusinessTyped): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(typed));
  } catch {
    // A browser may refuse to keep something. Then they type it once more.
  }
}
export function businessTyped(): BusinessTyped | null {
  try {
    const found = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<BusinessTyped> | null;
    return found && typeof found.name === "string" && typeof found.address?.street === "string"
      ? (found as BusinessTyped)
      : null;
  } catch {
    return null;
  }
}
export function forgetBusiness(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
