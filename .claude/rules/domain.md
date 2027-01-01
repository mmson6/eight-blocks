---
paths:
  - "packages/{core,adapters,backend,contracts,emails,words}/**"
  - "apps/{api,worker,web,mobile,roasters,stage}/**"
---

# Orders, money, numbers, gifts, businesses

What holds everywhere stands in `CLAUDE.md`. This is the rest, with the function that holds each rule. Use the function. Do not write a second one.

1. **Checkout is the payment, order is per roastery.** Never add roastery-specific fields to `checkout`.
2. **Snapshots are frozen.** Do not recompute a past order's fee, discount or tax from current rules. What the city promised on the day of the order (`orders.city_rules`: hold days, late box, time to report) stays with it, too: read it through `withPromised`.
3. **What goes outside is a row first.** The row (`refund` waiting, `shipment` buying), then the call with the row's id as its key, then the answer. What people see meanwhile is in `docs/FLOWS.md`, part 6.
4. **Non-joined listings show facts only.** No code path may copy photos, descriptions, or product lists from a roastery's site unless a roastery member started the import.
5. **An order is a `draft` until Stripe's webhook says it is paid.** No roastery sees a draft and no number counts it. A test order (`is_test`) is in no number either.
6. **Whether something is late is part of its situation** (`overdue`), and what is possible is sent as `allowed`. No screen works out either.
7. **An owner's numbers are closed to us.** Tables of migration 0008 that hold them are used only by the actors `user`, `support` and `numbers`. Never give `eb_system` a right on them, never log an amount, never put one into the outbox.
8. **Numbers come from `packages/core/src/business`.** Tax on an order comes from `orderTax`, the parts of a refund from `refundFor`, what can still go back from `whatIsLeft` (a bag is settled once: money or another bag, never both), what it costs the shop from `feesBackFor`. No page, email or job works out a sum by itself. Shown dollars add up through `dollarsThatAddUp`. A missing number is shown as missing.
9. **A regular order charges somebody who is not there.** What it costs comes from `priceOfTurn`, which roast it is from `roastFor`, the words of the yes from `regularTerms`, and they are kept with it. Money is set aside the day before and taken when orders close, only by `regularTurns`. A page that changes it sends the amount that stood on the button.
10. **Somebody else drinks a gift.** `orders.is_gift` keeps it out of taste, “Running low” and the giver's notes. The street that a friend typed goes to the box and to nobody else: pages for the giver go through `addressForGiver`, names on the lists of a shop through `nameForShop`, and whether a customer is known through `doorOf`.
11. **No email that sells something without `email_off`.** Ask it before sending, and put the postal address and “Stop these emails” under it.
12. **A business buys by other rules than a person.** What it pays us comes from `wholesaleRate`, whether tax is on it from `paysNoTax`, when it is due from `dueOn`, which roasts fit from `planOrders`. An order stands on an invoice when it has gone out, never before. Whoever changes something of a business holds the business first (`hold`).
13. **What comes in by itself is a guest.** A connected store, register or bank is only read, in the name of whoever connected it, and counts only after the owner has looked once and explained every name (`business/connected.ts`). One place has one source.

## Who decides what

Neither a screen nor an admin page decides any of these by itself. Whether a shop takes orders is `roastery.takes_orders`, nothing else.

| Question | Function in `packages/core` |
| --- | --- |
| Report of a problem | `decideProblem` |
| Claim | `nextClaimStep` |
| Opening | `missingToOpen` |
| New bag | `roastForNewBag` and `newBagMoney` |
| Unanswered question | `whenSilent` |
| New fee | `firstDayOf` |
| The fees a shop reads before it signs | `planToOffer` |
| When the coffee at home runs out | `whenGone` |
| Whether a coffee can be bought, and how it stands for its shop | `saleNow` and `coffeeNow` |
| Whether a roast can be called roasted | `roastNow` and `canBeRoasted` |
| The order of coffees in a list | `inOrder` |
| The three things of a week | `threeThings` |
| Time of a promised answer | `answerBy` |
| What somebody likes | `yourTaste` |
| What they think of a coffee | `opinionOf` |
| What a friend brings | `invitePoints` |
| Gift without an address | `whenGiftWaits` |
| How a shop stands | `standingOf` and `nextStanding` |
| A few words to followers | `newsProblem` |
