import type { OwnPlace, SalesSource } from "@eightblocks/contracts";

// Files of orders and roasts: where a program gives them out, and what their columns mean (Web 18.7, 16.9).

export const SOURCE: Readonly<Record<SalesSource, string>> = {
  shopify: "Shopify",
  square: "Square",
  squarespace: "Squarespace",
  wix: "Wix",
  woocommerce: "WooCommerce",
  csv: "a spreadsheet",
};
export const OWN: Readonly<Record<OwnPlace, string>> = {
  website: "Your website",
  counter: "Your counter",
  wholesale: "Wholesale",
};

/** The buttons as the programs call them. Read on December 25, 2026 in their help pages. */
export const WHERE: readonly { readonly name: string; readonly where: string }[] = [
  { name: "Shopify", where: "Orders, then Export. Choose the days, then “Export orders”." },
  {
    name: "Square",
    where: "Payments & Invoices, then Transactions. Choose the days, then Export, then “Item Detail CSV”.",
  },
  { name: "Squarespace", where: "Products & Services, then Orders, then Export data, then “Download CSV”." },
  { name: "Wix", where: "Orders, mark them, then Export. Choose “Item purchased”." },
  {
    name: "WooCommerce",
    where:
      "With an extension that exports orders, one line for each item. The store has no such button of its own.",
  },
  { name: "Something else", where: "Any CSV or Excel file with the day, what was sold, and the amount." },
];

/** What a column can mean, in the order in which it stands on the page. */
export const SALES_MEANING: Readonly<Record<string, string>> = {
  date: "The day",
  time: "The time",
  order: "Order number",
  item: "Coffee",
  variant: "Size",
  quantity: "How many",
  item_total: "Amount of the line, without tax",
  item_price: "Price of one",
  /** Not a column: one of the three amounts, whichever the file has. */
  amount: "The amount",
  subtotal: "Amount of the order, without tax and shipping",
  refunded: "Given back",
  category: "Kind of thing",
  status: "Paid or not",
  cancelled: "Cancelled",
  kind: "Sale or refund",
  shipping: "Shipped or picked up",
  shipping_paid: "Postage the customer paid",
  email: "Email",
  person: "Name of the customer",
  may_write: "Allowed messages",
};
export const ROAST_MEANING: Readonly<Record<string, string>> = {
  date: "The day",
  time: "The time",
  batch: "Number of the batch",
  coffee: "Coffee",
  green: "Green in",
  roasted: "Roasted out",
  note: "Note",
};
/** These stand on the page even when the file has none of them. */
export const ALWAYS: Readonly<Record<"sales" | "roast_log", readonly string[]>> = {
  sales: ["date", "order", "item", "quantity", "item_total"],
  roast_log: ["date", "coffee", "green", "roasted"],
};
