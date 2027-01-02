import type { App } from "@eightblocks/backend";
import type * as c from "@eightblocks/contracts";
import {
  type BillWhole,
  businessOrderNow,
  type Company,
  type CompanyTyped,
  type MenuShop,
  type OnTheList,
  type WholesaleBill,
  type WholesaleCredit,
  type WholesaleLine,
  type WholesaleOrder,
  type WholesaleRegular,
} from "@eightblocks/core";
import { iso, isoOrNull, sent } from "../views";

// An order, a bill and a list of prices as the pages of a business and of its roaster get them.

type Grind = "whole_bean" | "drip" | "espresso" | "french_press";

export const grindOf = (g: string) => g as Grind;

export const shopAddress = (s: MenuShop): string | null =>
  s.street
    ? `${s.street}, ${s.town ?? ""}, ${s.region} ${s.postalCode ?? ""}`.replace(/\s+/g, " ").trim()
    : null;

export const lineView = (l: WholesaleLine) => ({
  rowId: l.rowId,
  name: l.name,
  bags: l.bags,
  grams: l.grams,
  priceCents: l.price,
});

export const orderView = (o: WholesaleOrder, timeZone: string, forWhom: "shop" | "company", now: Date) => ({
  number: o.number,
  kind: o.kind,
  state: sent(businessOrderNow(o, now, timeZone, forWhom)),
  lines: o.lines.map(lineView),
  coffeeCents: o.coffee,
  taxCents: o.tax,
  roastOn: o.roastOn,
  goesOutOn: o.goesOutOn,
  getsThere: o.getsThere,
  openUntil: isoOrNull(o.openUntil),
  timeZone,
  grind: grindOf(o.grind),
  event: o.event,
  words: o.words,
  tracking: o.tracking,
  createdAt: iso(o.createdAt),
});

export const listView = (row: OnTheList) => ({
  rowId: row.rowId,
  name: row.name,
  isTheirs: row.isTheirs,
  priceCents: row.price,
  roasts: row.roasts.map((r) => ({ id: r.id, on: r.roastOn, orderBy: iso(r.orderBy) })),
});

export const companyView = (x: Company) => ({
  name: x.name,
  kind: x.kind,
  drinkers: x.drinkers,
  sellsItOn: x.sellsItOn,
});

export const creditView = (k: WholesaleCredit) => ({
  coffeeCents: k.coffee,
  taxCents: k.tax,
  because: k.because,
});

export const billView = ({ bill, parts, total, state }: BillWhole) => ({
  number: bill.number,
  month: bill.month,
  state: sent(state),
  issuedOn: bill.issuedOn,
  dueOn: bill.dueOn,
  coffeeCents: parts.reduce((n, p) => n + p.coffee, 0),
  taxCents: parts.reduce((n, p) => n + p.tax, 0),
  totalCents: total,
});

export const itemsOf = (b: BillWhole) => {
  const nameOf = (id: string) => b.shops.find((s) => s.id === id)?.name ?? "";
  return {
    items: b.orders.map((o) => ({
      order: o.number,
      outAt: isoOrNull(o.outAt),
      shop: nameOf(o.shopId),
      lines: o.lines.map(lineView),
      coffeeCents: o.coffee,
      taxCents: o.tax,
    })),
    credits: b.credits.map((k) => ({ order: k.number, shop: nameOf(k.shopId), ...creditView(k) })),
  };
};

export const isOurs = (b: WholesaleBill): boolean => b.shopId === null;

type Typed = Omit<c.CompanyInput, "overruled"> & {
  readonly address: { readonly unit?: string | null };
};

export const typed = (b: Typed): CompanyTyped => ({
  name: b.name,
  kind: b.kind,
  drinkers: b.drinkers,
  sellsItOn: b.sellsItOn,
  address: { ...b.address, unit: b.address.unit ?? null } as CompanyTyped["address"],
  deliverNote: b.deliverNote ?? null,
  email: b.email,
  phone: b.phone ?? null,
  grind: b.grind ?? "whole_bean",
});

export const linesOf = (r: WholesaleRegular, names: Readonly<Record<string, string>>) =>
  r.lines.map((l) => ({ rowId: l.rowId, name: names[l.rowId] ?? "", bags: l.bags }));

export const takenOutView = (t: WholesaleOrder["takenOut"][number]) => ({
  coffee: t.line.name,
  bags: t.line.bags,
  roastedOn: t.roastedOn,
  kind: t.kind,
});

export const stoppedView = (s: Awaited<ReturnType<App["wholesalePages"]["orderOf"]>>["stopped"][number]) => ({
  coffee: s.line.name,
  roastedOn: s.stop.roastedOn,
  kind: s.stop.kind,
  message: s.stop.toldAt ? s.stop.message : null,
});
