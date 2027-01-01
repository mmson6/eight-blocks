# Working in this repo

Eight Blocks is a marketplace for local coffee roasteries. Read these before changing anything:

- `docs/PRODUCT.md`: what the product does and every business rule
- `docs/FLOWS.md`: what may happen to an order, who pays, and every situation with its page numbers
- `docs/OWNERS.md`: claiming a page, coffees, roast days, who on a team may do what
- `docs/PROBLEMS.md`: the 23 things that go wrong with an order, what happens first, who pays
- `docs/NUMBERS.md`: the owner's numbers: formulas, sources, who can see them
- `docs/JOBS_AND_MESSAGES.md`: every timed job, every message with its trigger, alarms, what we keep and for how long, limits against misuse
- `docs/WHOLESALE.md`: cafés and offices that buy 5 lb bags: accounts, orders, invoices, the certificate
- `docs/WORDS.md`: what a page says in the cases that are not drawn
- `docs/API.md`: the pages and app screens that need a server call. The exact list, made from the code: `docs/CALLS.md`
- `docs/PRINCIPLES.md`: by which principles the code is written, tested and changed, and what stops us
- `docs/ARCHITECTURE.md`: structure, data model, technical flows. Every table, made from the migrations: `docs/TABLES.md`. Why something is so: `docs/decisions/`
- `docs/DESIGN.md`: tokens, type, logo, content rules
- `docs/MOBILE.md`: the two apps, for customers and for roasteries: how they are made, tested, built and sent out. The words for the stores: `docs/STORES.md`
- `docs/BUILD_PLAN.md`: what is built and what is open. `docs/DEPLOY.md`: how it gets onto the servers. `docs/NEEDS_MIKE.md`: what only the product owner can do

## Code standards

Mike asked for these on December 31, 2026: simple code that scales and that somebody else can keep up. A longer set, with a command that says whether the code is sound, waits for his yes. Until then these count.

1. **The smallest change that solves the problem for good.** No layer, option, setting or helper that nothing uses yet.
2. **Look for the home first.** A business rule has one, in `core`; a sentence that the website and the apps both say has one, in `packages/words`; a call has one shape, in `contracts`. Change it there, and do not write a second one.
3. **What is true about an order is decided once,** from the facts and the time, in `core`. A page, an email, a notice or a widget only puts the answer into words. It never works it out from `status` and other fields. Many of them still do: that one place is the next piece of work (`docs/PROGRESS.md`, “Paused here”). Until then, add no new one.
4. **Take something out.** Whoever makes something unused takes it away in the same change: code, test, sentence, column, document.
5. **Repair the cause, not the screen on which somebody saw it.** The second time the same kind of mistake comes up, change the structure so that it cannot happen: a type, a constraint, one function in place of three.
6. **It works for many.** A list is read by key and has an end. A call asks the database as often for many rows as for a few. What runs every minute, or for every tablet every ten seconds, reads through an index. The servers keep nothing in memory that another one would miss, and slow work goes to the worker.
7. **A function does one thing,** and a file is about one thing. No command checks that yet. Limits in `biome.json` come next.

**A test** has to answer three questions with yes, or it is not written, and if it exists it goes: Would it fail for something that costs somebody money, safety, data or a main job? Is it the only one that would? Would it still pass if the code were written anew with the same behavior? A mistake brings at most one, best as one more row of a table that is there, and none if the compiler or the database forbids it from now on.

| Level                                  | For                                                                                                      | Not for                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Unit tests (`core`, `words`, the apps) | Every edge of a rule, as one table                                                                       | How parts are wired                                      |
| `apps/stage`                           | What only a server with a database shows: who may, what is saved, what money moves, which message leaves | Every edge of a rule once more                           |
| `apps/e2e`                             | That a person gets through a situation of `docs/FLOWS.md`                                                | Amounts, letters, what happens without anybody on a page |

**A review** is done once, by somebody who did not write the change, and looks for what would hurt: wrong money, coffee that nobody should drink, data that is lost or goes to the wrong person, a main job that cannot be done, a false sentence that costs a trip or a bag, a second home for a rule. What it finds is repaired and looked at once more. Then it is over. Anything smaller is noted, and nobody starts a new round for it.

## Rules

1. **Dependency direction is `apps → adapters → core`.** `packages/core` never imports Fastify, Kysely, Stripe, Next, or any vendor SDK. Reach the outside world through a port. The website imports `contracts`, `words`, `ui` and `@eightblocks/core/live`, nothing else. The apps the same with `phone` in the place of `ui`.
2. **No hard-coded rates or amounts.** Fees, discounts, and points come from `fee_plan`, `promo_rule`, and `points_policy`. If a test needs a rate, seed it.
3. **Money is integer cents.** No floats for money. Round once, at the edge, and say how.
4. **Every money movement is a ledger entry** whose postings sum to zero, written in the same transaction as the state change.
5. **Checkout is the payment, order is per roastery.** Never add roastery-specific fields to `checkout`.
6. **Snapshots are frozen.** Do not recompute a past order's fee, discount or tax from current rules. What the city promised on the day of the order (`orders.city_rules`: hold days, late box, time to report) stays with it, too: read it through `withPromised`.
7. **Time goes through `Clock`.** No `new Date()` in `core`.
8. **Side effects go through the outbox.** Do not send email or call a vendor inside a request transaction. The row comes first (`refund` waiting, `shipment` buying), then the call with the row's id as its key, then the answer. What people see meanwhile is in `FLOWS.md`, part 6.
9. **Schema changes are new migration files.** Never edit a migration that has run on staging.
10. **Non-joined listings show facts only.** No code path may copy photos, descriptions, or product lists from a roastery's site unless a roastery member started the import.

11. **Every database call goes through `withActor`, and one that only reads through `withLook`** (in a use case: `unit.run` and `unit.look`). Pick the narrowest actor that works. What runs in `unit.run` can begin again from the start, so it remembers nothing outside of itself. A new table enables row-level security and declares its policies in the same migration.
12. **An order is a `draft` until Stripe's webhook says it is paid.** No roastery sees a draft and no number counts it. A test order (`is_test`) is in no number either.
13. **An order changes only through `applyAction`** in `packages/core/src/orders/transitions.ts`. The API sends `allowedActions`; no screen works out by itself what is possible. Whether something is late is answered by `overdue`.
14. **An owner's numbers are closed to us.** Tables of migration 0008 that hold them are used only by the actors `user`, `support` and `numbers`. Never give `eb_system` a right on them, never log an amount, never put one into the outbox.
15. **Numbers come from `packages/core/src/business`.** Tax on an order comes from `orderTax`, the parts of a refund from `refundFor`, what can still go back from `whatIsLeft` (a bag is settled once: money or another bag, never both), what it costs the shop from `feesBackFor`. No page, email or job works out a sum by itself. Shown dollars add up through `dollarsThatAddUp`. A missing number is shown as missing.
16. **A report goes through `decideProblem`, a claim through `nextClaimStep`, an opening through `missingToOpen`, a new bag through `roastForNewBag` and `newBagMoney`, an unanswered question through `whenSilent`, a new fee through `firstDayOf`, the fees a shop reads before it signs through `planToOffer`, the coffee somebody has at home through `whenGone`, the order of coffees through `inOrder`, the three things of a week through `threeThings`, the time of a promised answer through `answerBy`, what somebody likes through `yourTaste`, what they think of a coffee through `opinionOf`, what a friend brings through `invitePoints`, a gift without an address through `whenGiftWaits`, how a shop stands through `standingOf` and `nextStanding`, a few words to followers through `newsProblem`.** Neither a screen nor an admin page decides on its own. Whether a shop takes orders is `roastery.takes_orders`, nothing else.
17. **A regular order charges somebody who is not there.** What it costs comes from `priceOfTurn`, which roast it is from `roastFor`, the words of the yes from `regularTerms`, and they are kept with it. Money is set aside the day before and taken when orders close, only by `regularTurns`. A page that changes it sends the amount that stood on the button.
18. **Somebody else drinks a gift.** `orders.is_gift` keeps it out of taste, “Running low” and the giver's notes. The street that a friend typed goes to the box and to nobody else: pages for the giver go through `addressForGiver`, names on the lists of a shop through `nameForShop`, and whether a customer is known through `doorOf`.
19. **No email that sells something without `email_off`.** Ask it before sending, and put the postal address and “Stop these emails” under it.
20. **A business buys by other rules than a person.** What it pays us comes from `wholesaleRate`, whether tax is on it from `paysNoTax`, when it is due from `dueOn`, which roasts fit from `planOrders`. An order stands on an invoice when it has gone out, never before. Whoever changes something of a business holds the business first (`hold`).
21. **What comes in by itself is a guest.** A connected store, register or bank is only read, in the name of whoever connected it, and counts only after the owner has looked once and explained every name (`business/connected.ts`). One place has one source.
22. **Nothing names a city.** No Chicago or Illinois constants. Place-bound data hangs off `market`; times use the roastery's time zone.

## Definition of done for a slice

- The code standards above hold, for what was there before, too, if the change touches it
- What the calls of the slice change is tested over HTTP on a real database (`apps/stage`), with fakes only for the companies outside: the way it should go, and each no that matters
- Every situation of `docs/FLOWS.md` that the slice touches has one Playwright test, which carries its number as a tag (`@s13`). `apps/e2e/src/lists.ts` fails a full run if a situation, a page or a call has none. A new piece of the kit stands on `/gallery`
- `pnpm openapi` run: it writes `openapi.json` and `docs/CALLS.md`. After a new migration `pnpm --filter @eightblocks/adapters schema`: the types and `docs/TABLES.md`
- A screen of the app is seen by a test in `apps/e2e/app` and stands in `apps/e2e/lists/screens.ts`. One of the app for roasteries: `apps/e2e/roasters`, `apps/e2e/lists/roaster-screens.ts`. A call that an app uses only ever gets more fields (`pnpm api:check`)
- UI checked with a browser screenshot at 390px and 1280px, and axe has no violations
- No new lint or type errors

## When unsure

If a business rule is in none of `PRODUCT`, `FLOWS`, `OWNERS`, `PROBLEMS`, `NUMBERS` and `JOBS_AND_MESSAGES`, stop and ask. A new message needs a line there first: when it goes out, to whom, and whether it can be switched off. A rule marked **(proposed)** is drawn, but the product owner has not confirmed it. Keep its number in one place, a column of `market` or one constant in `core`, so that another answer is a small change. Do not invent a rate, a policy, or copy. Tax rates, due days and limits come from `sales_tax_rate` and `sales_tax_rule`, with a source and the day somebody checked it.
