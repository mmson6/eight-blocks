import { applyRate, assertBps, type Cents, cents } from "../shared/money";

export const GRAMS_PER_LB = 453.592;

/** Everything that decides what is left from one bag. All of it is the roastery's own data. */
export interface BagInput {
  readonly priceCents: Cents;
  readonly grams: number;
  /** What a pound of green coffee cost, delivered. */
  readonly greenCentsPerLb: Cents;
  /** Weight lost in the roaster. 1500 = 15%. */
  readonly lossBps: number;
  /** Bag, valve and label. */
  readonly packagingCents: Cents;
  readonly cardRateBps: number;
  readonly cardFixedCents: Cents;
  readonly commissionBps: number;
  /** Postage and box the roastery pays itself. Zero for pickup, or when the customer paid it. */
  readonly postageCents: Cents;
}

export interface BagResult {
  readonly price: Cents;
  readonly beans: Cents;
  readonly packaging: Cents;
  readonly card: Cents;
  readonly commission: Cents;
  readonly postage: Cents;
  /** What the bag leaves for rent, wages and the owner. Can be negative. */
  readonly left: Cents;
  readonly leftBps: number;
}

/** Pounds of green coffee needed for `grams` of roasted coffee. */
export function greenLbFor(grams: number, lossBps: number): number {
  assertBps(lossBps);
  if (lossBps >= 10_000) throw new RangeError("A roast cannot lose all of its weight");
  return grams / GRAMS_PER_LB / (1 - lossBps / 10_000);
}

/** "Where does the price of this bag go?" The parts always add up to the price. */
export function leftPerBag(input: BagInput): BagResult {
  if (input.priceCents <= 0) throw new RangeError("A bag needs a price above zero");
  const beans = cents(Math.round(greenLbFor(input.grams, input.lossBps) * input.greenCentsPerLb));
  const card = cents(applyRate(input.priceCents, input.cardRateBps) + input.cardFixedCents);
  const commission = applyRate(input.priceCents, input.commissionBps);
  const left = cents(
    input.priceCents - beans - input.packagingCents - card - commission - input.postageCents,
  );
  return {
    price: input.priceCents,
    beans,
    packaging: input.packagingCents,
    card,
    commission,
    postage: input.postageCents,
    left,
    leftBps: Math.round((left / input.priceCents) * 10_000),
  };
}
