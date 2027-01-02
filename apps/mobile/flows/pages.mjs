// What the walk on a simulated phone opens after the flows, one page after the other, and what the pretend world needs for it first
// (scripts/walk.mjs). The last flow has left Dana signed in.

const GUJI = "blue-door/ethiopia-guji-hambela";

/** This flow leaves Dana signed in, with a bag that is ready. */
export const last = "pick-up.yaml";

export const before = async (given) => {
  const { number } = await given("given/order", { email: "dana@example.com", lines: [{ coffee: GUJI }] });
  await given("given/until", { number, status: "ready" });
  return { number };
};

export const pages = ({ number }) => ({
  today: "/",
  shop: "/shop",
  coffees: "/coffees",
  coffee: `/coffee/${GUJI}`,
  options: "/options?shop=blue-door&coffee=ethiopia-guji-hambela",
  roasters: "/roasters",
  map: "/map",
  roaster: "/roaster/blue-door",
  about: "/about/blue-door",
  schedule: "/schedule/blue-door",
  orders: "/orders",
  order: `/order/${number}`,
  friend: `/friend?number=${number}`,
  counter: `/counter/${number}`,
  code: `/code/${number}`,
  problem: `/problem/${number}`,
  shelf: "/shelf",
  brew: "/brew",
  scan: "/scan",
  bag: "/bag",
  you: "/you",
  points: "/points",
  taste: "/my-taste",
  invite: "/invite",
  settings: "/settings",
  look: "/look",
  notices: "/notices",
  help: "/help",
  privacy: "/legal/privacy",
});

/** Large letters, and at night. */
export const again = ["today", "coffee", "options", "order", "shelf", "bag", "points"];

/** As they are called in app.config.ts. */
export const widgets = ["My next pickup", "The next roast", "At home"];
