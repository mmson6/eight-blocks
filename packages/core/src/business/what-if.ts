// "What if you ask $1 more?" (Web 16.12). The page works this out while somebody moves a slider, with this very code,
// so nothing in here may need a server. It knows only numbers.

/** An average week of the last eight, in cents and bags. */
export interface WhatIfBase {
  /** Bags at the counter, on the website and on Eight Blocks, and how many of them are small ones. */
  readonly bags: number;
  readonly smallBags: number;
  /** What these bags left, and what wholesale left. */
  readonly retailLeft: number;
  readonly wholesaleLeft: number;
  /** What the beans in them cost. */
  readonly retailBeans: number;
  readonly wholesaleBeans: number;
  /** Rent, wages and the rest, with the usual repairs, less what drinks bring. */
  readonly shop: number;
  /** What a card takes of a dollar more, in basis points. */
  readonly cardBps: number;
}
export interface WhatIfChange {
  /** Cents more for each small bag. */
  readonly price: number;
  /** Percent more or fewer bags. */
  readonly bags: number;
  /** Percent more or less for green. */
  readonly green: number;
  /** Cents more or less a week for the shop. */
  readonly shop: number;
}
export interface WhatIfResult {
  /** Kept in a week, in cents. */
  readonly now: number;
  readonly after: number;
  readonly bagsThen: number;
  /** How many bags may go missing before less is kept than now. Below zero: so many more are needed. Null: no number does. */
  readonly canLose: number | null;
}

export function whatIf(base: WhatIfBase, change: WhatIfChange): WhatIfResult {
  const more = base.smallBags * change.price * (1 - base.cardBps / 10_000);
  const green = change.green / 100;
  const share = 1 + change.bags / 100;
  // What each part of a usual week leaves with the new prices.
  const perWeek = base.retailLeft + more - green * base.retailBeans;
  const others = base.wholesaleLeft - green * base.wholesaleBeans - base.shop - change.shop;
  const now = base.retailLeft + base.wholesaleLeft - base.shop;
  const even = perWeek > 0 ? (now - others) / perWeek : null;
  return {
    now: Math.round(now),
    after: Math.round(perWeek * share + others),
    bagsThen: Math.round(base.bags * share),
    canLose: even === null ? null : Math.floor(base.bags * (1 - even) + 1e-9),
  };
}
