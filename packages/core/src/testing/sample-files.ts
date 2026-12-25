import { addDays, type PlainDate, plainDate, weekday } from "../shared/plain-date";

// Files as stores, registers, and roasting software export them, for tests. Nobody in them is real, and the same call
// always makes the same file.

/** Small and always the same, so that a test can count on what comes out. */
function dice(seed: number): (sides: number) => number {
  let x = seed;
  return (sides) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return Math.floor((x / 2147483648) * sides);
  };
}
const daysOf = (from: string, until: string): PlainDate[] => {
  const out: PlainDate[] = [];
  for (let d = plainDate(from); d <= until; d = addDays(d, 1)) out.push(d);
  return out;
};
const two = (n: number) => String(n).padStart(2, "0");
const csv = (rows: readonly (readonly (string | number)[])[]) =>
  `${rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replaceAll('"', '""')}"` : c)).join(",")).join("\n")}\n`;

const PEOPLE = [
  ["Nora Webb", "nora@example.com"],
  ["Sam Ito", "sam@example.com"],
  ["Priya Nair", "priya@example.com"],
  ["Tom Alvarez", "tom@example.com"],
  ["June Park", "june@example.com"],
  ["Eli Stone", "eli@example.com"],
] as const;
const ONLINE = [
  ["House Espresso - 12 oz", 18],
  ["Guji Hambela - 12 oz", 22],
  ["House Espresso - 2 lb", 42],
  ["Brazil Cerrado - 12 oz", 17],
  ["Honduras Marcala - 12 oz", 19],
  ["Blue Door Mug", 18],
] as const;

/** The order export of Shopify: one line for each thing, and the sums only on the first line of an order. */
export function shopifyOrders(
  from: string,
  until: string,
  also: readonly (readonly [item: string, price: number])[] = [],
): string {
  const roll = dice(7);
  let number = 3000 + (Number(from.slice(5, 7)) * 31 + Number(from.slice(8))) * 10;
  const items = [...ONLINE, ...also];
  const rows: (string | number)[][] = [
    [
      "Name",
      "Email",
      "Financial Status",
      "Accepts Marketing",
      "Subtotal",
      "Shipping",
      "Taxes",
      "Total",
      "Discount Amount",
      "Shipping Method",
      "Created at",
      "Lineitem quantity",
      "Lineitem name",
      "Lineitem price",
      "Billing Name",
      "Cancelled at",
      "Refunded Amount",
    ],
  ];
  for (const on of daysOf(from, until)) {
    const orders = 1 + roll(3);
    for (let i = 0; i < orders; i++) {
      number++;
      const [name, email] = PEOPLE[roll(PEOPLE.length)] ?? PEOPLE[0];
      const lines = [items[(number * 5 + roll(3)) % items.length] ?? ONLINE[0]];
      if (roll(3) === 0) lines.push(items[roll(items.length)] ?? ONLINE[1]);
      const sum = lines.reduce((n, [, price]) => n + price, 0);
      const mailed = roll(3) > 0;
      const at = `${on} ${two(8 + roll(12))}:${two(roll(60))}:10 -0500`;
      lines.forEach(([item, price], j) => {
        rows.push([
          `#${number}`,
          email,
          ...(j === 0
            ? ["paid", number % 2 ? "yes" : "no", sum.toFixed(2), mailed ? "5.00" : "0.00", "0.00"]
            : ["", "", "", "", ""]),
          ...(j === 0
            ? [(sum + (mailed ? 5 : 0)).toFixed(2), "0.00", mailed ? "USPS Ground Advantage" : "Local pickup"]
            : ["", "", ""]),
          at,
          1,
          item,
          price.toFixed(2),
          name,
          "",
          "0.00",
        ]);
      });
    }
  }
  return csv(rows);
}

const COUNTER = [
  ["Beans", "House Espresso", "12 oz", 18],
  ["Beans", "Ethiopia Guji Hambela", "12 oz", 22],
  ["Beans", "Decaf Peru Cajamarca", "12 oz", 19],
  ["Drinks", "Oat latte", "Regular", 5.5],
  ["Drinks", "Drip coffee", "Regular", 3.5],
  ["Food", "Banana bread", "Regular", 4],
] as const;

/** The item export of a Square register. The shop is closed on Monday and Tuesday. */
export function squareItems(from: string, until: string): string {
  const roll = dice(11);
  let number = 100;
  const rows: (string | number)[][] = [
    [
      "Date",
      "Time",
      "Category",
      "Item",
      "Qty",
      "Price Point Name",
      "Gross Sales",
      "Discounts",
      "Net Sales",
      "Tax",
      "Transaction ID",
      "Event Type",
    ],
  ];
  for (const on of daysOf(from, until)) {
    if ([1, 2].includes(weekday(on))) continue;
    const sales = 6 + roll(6);
    for (let i = 0; i < sales; i++) {
      number++;
      const [category, item, size, price] = COUNTER[(number + roll(2)) % COUNTER.length] ?? COUNTER[0];
      rows.push([
        `${on.slice(5, 7)}/${on.slice(8)}/${on.slice(2, 4)}`,
        `${8 + Math.floor((i * 8) / sales)}:${two(roll(60))}:00`,
        category,
        item,
        1,
        size,
        `$${price.toFixed(2)}`,
        "$0.00",
        `$${price.toFixed(2)}`,
        "$0.00",
        `T${number}`,
        "Payment",
      ]);
    }
  }
  return csv(rows);
}

/** A list of roasts as roasting software exports it. */
export function roastList(from: string, until: string): string {
  const roll = dice(3);
  const beans = ["House Espresso", "Guji Hambela", "Brazil Cerrado", "Decaf Peru"] as const;
  const loss = [0.2, 0.12, 0.15, 0.16] as const;
  const rows: (string | number)[][] = [["Date", "Title", "Weight In (lb)", "Weight Out (lb)"]];
  for (const on of daysOf(from, until)) {
    if (![2, 4].includes(weekday(on))) continue;
    beans.forEach((bean, i) => {
      const green = 8 + roll(5);
      rows.push([on, bean, green.toFixed(1), (green * (1 - (loss[i] ?? 0.15) + roll(3) / 200)).toFixed(2)]);
    });
  }
  return csv(rows);
}
