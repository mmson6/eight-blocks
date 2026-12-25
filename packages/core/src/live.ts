// The sums that answer while somebody types or moves a slider. The website may use this file and nothing else of core,
// so everything in here takes plain numbers and needs no server. The same functions run behind every page.

export { perDay, priceChange, type RegularCost, shopCostsFor } from "./business/kept";
export { type WhatIfBase, type WhatIfChange, type WhatIfResult, whatIf } from "./business/what-if";
export { cents } from "./shared/money";
