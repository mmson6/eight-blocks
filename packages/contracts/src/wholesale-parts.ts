import { z } from "zod";
import { AddressInput } from "./buying";
import { Cents, Day, Grind, Moment } from "./common";
import { BusinessLine, CompanyKind, InvoiceNow } from "./wholesale";

// What the calls of a business and of its roaster have in common. It stays inside of this package, so it is not in index.ts.

const Bags = z.number().int().min(0).max(200);
const Wanted = z.object({ rowId: z.uuid(), bags: Bags });
export const Lines = z.array(Wanted).max(60);
export const CompanyAddress = AddressInput.omit({ recipient: true });
export const OnList = z.object({
  rowId: z.string(),
  name: z.string(),
  /** Made for this company alone. */
  isTheirs: z.boolean(),
  priceCents: Cents,
  /** The next roasts it is in. */
  roasts: z.array(z.object({ id: z.string(), on: Day, orderBy: Moment })),
});
export const CompanyInput = z.object({
  name: z.string().trim().min(1).max(100),
  kind: CompanyKind,
  drinkers: z.number().int().min(1).max(5000).nullable(),
  sellsItOn: z.boolean(),
  address: CompanyAddress,
  /** They read what the mail says about the address, and it is right. */
  overruled: z.boolean().default(false),
  deliverNote: z.string().trim().max(300).nullable().default(null),
  email: z.email().max(200),
  phone: z.string().trim().max(30).nullable().default(null),
  grind: Grind.default("whole_bean"),
});
export type CompanyInput = z.input<typeof CompanyInput>;
/** A roast that was stopped, and this order has bags of it. */
export const StoppedInOrder = z.object({
  coffee: z.string(),
  roastedOn: Day,
  kind: z.enum(["quality", "safety"]),
  /** Null: nobody has been told yet. */
  message: z.string().nullable(),
});
/** Its roast was stopped before it left, so it is not in this order anymore. */
export const TakenOut = z.object({
  coffee: z.string(),
  bags: z.number(),
  roastedOn: Day,
  kind: z.enum(["quality", "safety"]),
});
export const RegularLine = z.object({
  rowId: z.string(),
  name: z.string(),
  bags: z.number(),
  /** `sold_out`: it comes back by itself. `over`: it does not. */
  state: z.object({ is: z.enum(["here", "sold_out", "over"]) }),
});
export const BillLine = z.object({
  number: z.string(),
  /** "2027-04": the month it collects. Null: one delivery. */
  month: z.string().nullable(),
  state: InvoiceNow,
  issuedOn: Day.nullable(),
  dueOn: Day,
  coffeeCents: Cents,
  taxCents: Cents,
  totalCents: Cents,
});
export const BillItem = z.object({
  order: z.string(),
  outAt: Moment.nullable(),
  shop: z.string(),
  lines: z.array(BusinessLine),
  coffeeCents: Cents,
  taxCents: Cents,
});
export const BillCredit = z.object({
  order: z.string(),
  shop: z.string(),
  coffeeCents: Cents,
  taxCents: Cents,
  because: z.string(),
});
