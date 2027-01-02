// The sums that answer while somebody types or moves a slider. The website may use this file and nothing else of core,
// so everything in here takes plain numbers and needs no server. The same functions run behind every page.

export { isPayoutMoving, type PayoutNow } from "./books/payout-now";
export { perDay, priceChange, type RegularCost, shopCostsFor } from "./business/kept";
export { batchesFor, isUnusual, type LossRange, lossOf } from "./business/roast-loss";
export { type WhatIfBase, type WhatIfChange, type WhatIfResult, whatIf } from "./business/what-if";
export {
  type CoffeeNow,
  type CoffeeStep,
  coffeeNow,
  coffeeSteps,
  isOnPage,
  isOnSale,
  type SaleNow,
} from "./catalog/coffee-now";
export { OUR_PATHS } from "./directory/link-name";
export {
  hasEnded,
  isInBusiness,
  isNotOpenYet,
  type ListingNow,
  type PaperNow,
  type ShopNow,
} from "./directory/shop-now";
export { firstNewsAt } from "./orders/first-news";
export type { GiftNow } from "./orders/gift-now";
export { type LabelNow, labelOf, needsLabel, waitsForLabel } from "./orders/label-now";
export { comesOn, type OnItsWay } from "./orders/mail-days";
export { type MailHolidayName, usualMailHolidays } from "./orders/mail-holidays";
export {
  type BagIs,
  bagOf,
  canBeFetched,
  type InTheMail,
  isBehind,
  isHeld,
  isInTheShop,
  isRoasted,
  isUnderWay,
  mailOf,
  mayHaveIt,
  meanwhileOf,
  neverLeft,
  type OrderNow,
  type OrderPlace,
  placeOf,
  waitsForThem,
} from "./orders/order-now";
export { goesToCard, type RefundNow } from "./orders/refund-now";
export { canBeRoasted, type RoastNow, roastNow } from "./orders/roast-now";
export { UNDO_READY_MINUTES } from "./orders/transitions";
export type { DisputeNow } from "./problems/dispute-now";
export {
  type Given,
  givenFrom,
  isCostKnown,
  isReportOpen,
  mayAskIfRight,
  needsUs,
  type ReportAtShop,
  type ReportForUs,
  type ReportNow,
} from "./problems/report-now";
export { isTalkNews, isTalkOver, type TalkNow } from "./problems/talk-now";
export {
  AGAIN_WITHIN_DAYS,
  LARGEST_OVER_DAYS,
  LAST_DAYS,
  MARKS,
  NEAR_MILES,
  NEW_CUSTOMER_COST,
  type OurShare,
} from "./quality/how-it-goes";
export { changesFrom, comesNext, type RegularNow, regularIsOn, type TurnNow } from "./regular/regular-now";
export { isNotSo, type NotSo } from "./regular/rhythm";
export type { CertificateNow } from "./shared/certificate";
export * from "./shared/limits";
export { atLocal, localTime } from "./shared/local-time";
export { patternOf, saidBy } from "./shared/mistake";
export { cents } from "./shared/money";
export { plainDate } from "./shared/plain-date";
export { TIME_ZONES } from "./shared/us";
export { LONGEST_PAUSE_DAYS } from "./use-cases/work/longest-pause";
export { type InvoiceNow, isOwed } from "./wholesale/bill";
export {
  type BusinessOrderNow,
  businessOrderIsOver,
  businessOrderIsRoasted,
  businessOrderIsToGo,
  businessOrderMayGo,
} from "./wholesale/order-now";
export type { BusinessRegularNow } from "./wholesale/regular-now";
export { type AccountNow, accountIsOver } from "./wholesale/terms";
