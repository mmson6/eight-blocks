// What the walk on a simulated phone opens after the flows, one page after the other, and what the pretend world needs for it first
// (apps/mobile/scripts/walk.mjs). The last flow has left Ana signed in. Here it becomes the morning of the next roast, so that every page has
// something on it.

/** Ana, with Dana's bag handed over and Owen's on the shelf. */
export const last = "counter.yaml";

const ROAST = "2027-04-22";

export const before = async (given) => {
  await given("given/business");
  const { number } = await given("given/order", {
    email: "priya@example.com",
    name: "Priya Shah",
    lines: [{ coffee: "blue-door/brazil-cerrado" }, { coffee: "blue-door/house-espresso" }],
  });
  await given("given/order", {
    email: "omar@example.com",
    name: "Omar Haddad",
    lines: [{ coffee: "blue-door/brazil-cerrado", quantity: 3 }],
  });
  await given("given/clock", { to: `${ROAST}T13:05:00Z` });
  const { id } = await given("given/idOf", { coffee: "brazil" });
  return { number, id };
};

export const pages = ({ number, id }) => ({
  today: "/",
  orders: "/orders",
  ship: "/orders?show=ship",
  order: `/order/${number}`,
  more: `/order/${number}?more=1`,
  write: `/write/${number}`,
  "cannot-make": `/cannot-make?number=${number}`,
  find: "/find",
  scan: "/scan",
  code: "/code",
  closing: "/closing",
  roast: `/roast?on=${ROAST}`,
  "roast-coffee": `/roast-coffee/${ROAST}/${id}`,
  weigh: `/weigh?on=${ROAST}&coffee=${id}&batch=1`,
  amounts: `/amounts?on=${ROAST}&coffee=${id}`,
  pack: `/pack/${ROAST}`,
  stickers: `/stickers?on=${ROAST}`,
  "roast-days": "/roast-days",
  "move-roast": `/move-roast?on=${ROAST}`,
  "roast-log": "/roast-log",
  coffees: "/coffees",
  coffee: `/coffee/${id}`,
  price: `/price/${id}`,
  details: `/details/${id}`,
  "sold-out": `/sold-out?id=${id}`,
  "ready-bags": `/ready-bags?id=${id}`,
  "new-coffee": "/new-coffee",
  green: "/green",
  count: "/count",
  arrived: "/arrived",
  numbers: "/numbers",
  week: "/week",
  sales: "/sales",
  bags: "/bags",
  missing: "/missing",
  receipt: "/receipt",
  costs: "/costs",
  payouts: "/payouts",
  ahead: "/ahead",
  problems: "/problems",
  notices: "/notices",
  shop: "/shop",
  pickup: "/shop/pickup",
  "days-off": "/shop/days-off",
  team: "/shop/team",
  tablets: "/shop/tablets",
  alerts: "/shop/alerts",
  printers: "/shop/printers",
  qr: "/shop/qr",
  help: "/shop/help",
  me: "/me",
  "write-to-us": "/write-to-us",
});

/** Large letters, and at night. */
export const again = ["today", "orders", "order", "roast", "weigh", "amounts", "coffee", "numbers", "shop"];
/** On a tablet that somebody turns while the page is open. */
export const turned = ["today", "order", "weigh", "sales", "costs"];

/** As they are called in app.config.ts. */
export const widgets = ["Roast today", "On the shelf", "This week", "Next roasts", "Today, coffee by coffee"];
