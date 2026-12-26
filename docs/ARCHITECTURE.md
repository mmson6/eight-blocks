# Hereabouts: architecture

Status: v3, 2026-12-24. Adds the owner's side: claiming, coffees, problems and the numbers. Library versions were checked in November 2026; re-check before installing.

## Stack

| Concern | Choice |
| --- | --- |
| Monorepo | pnpm + Turborepo |
| API | Fastify 5, fastify-type-provider-zod 7 (Zod 4), @fastify/swagger → OpenAPI → orval-generated client. REST under `/v1` |
| DI | Awilix 13 (14 is the first job, `PRINCIPLES.md`, part 10) + @fastify/awilix 8. PROXY mode, strict, function factories, explicit registration, singletons only: who asks and the transaction are arguments |
| Database | PostgreSQL, Kysely, plain SQL migrations |
| Jobs | pg-boss 12 with an outbox table |
| Auth | Better Auth 1.7 (organization plugin for roastery staff) |
| Web | Next.js 16, UI only. No business logic and no direct database access |
| Payments | Stripe Connect, separate charges and transfers. The platform is the merchant of record |
| Shipping labels | EasyPost |
| Email / SMS | Resend / Twilio (SMS off until registration is approved) |
| Tests | Vitest 5 on a real PostgreSQL, fast-check and Stryker for money, Playwright with axe |
| Hosting | Vercel (web), Fly.io (api, worker), Neon (Postgres) |

Not used: tRPC, ts-rest (archived), Drizzle, Testcontainers. By which principles we write the code, and why: `PRINCIPLES.md`.

## Layout

```
hereabouts/
  apps/
    api/        Fastify server: routes, composition root
    worker/     pg-boss consumers, scheduled jobs
    web/        Next.js UI
  packages/
    core/       domain + use cases. No framework imports
    adapters/   Postgres repos, Stripe, EasyPost, Resend, Twilio, importers
    contracts/  Zod schemas shared by api and clients
    api-client/ generated from openapi.json (comes with M1)
    ui/         design tokens and components
    testing/    test helpers (temporary database); re-exports the fakes
  db/migrations/
  docs/
```

Dependency rule: `apps → adapters → core`. `core` imports nothing from Fastify, Kysely, Stripe, or Next.

## Modules in `core`

`identity`, `directory` (listings, claims), `catalog` (coffees, sets, what a coffee needs), `import`, `checkout`, `orders`, `fulfillment`, `problems` (reports, questions to a shop, stopped batches, lost boxes), `pricing` (fees, promotions, points), `ledger`, `payouts`, `business` (the owner's numbers), `shelf` (the bags a customer has at home), `notifications`, `admin`.

Written and tested so far: `pricing`, `orders`, `directory`, `catalog`, `problems`, `shelf` and `business`, as pure functions. They know no table and no clock. The design files and the clickable page run the same code.

`business` and `pricing` never import each other. Fees do not depend on an owner's numbers, and this is how it stays true.

A modular monolith: one deployable API, modules talk through use-case functions and domain events, never through each other's tables.

## Ports

A port is an interface in `core` for something outside of it. Two exist today. Each of the others is written with the slice that needs it first, together with its fake.

| Port | What it does | Behind it | Comes with |
| --- | --- | --- | --- |
| `Clock` | Says what time it is | The system clock | Exists |
| `FeePlanReader` | Fee plans, and which shop has which | Postgres | Exists |
| `Outbox` | Events and messages, written in the same transaction as the change | Postgres, pg-boss | M0 |
| `EmailSender` | Sends one email | Resend | M0 |
| `PaymentGateway` | Takes a payment, gives money back, says what became of it | Stripe | M1 |
| `FileStorage` | Photos, licenses, receipts | Open | M2 |
| `CatalogImporter` | Coffees from a Shopify address or a file | The store's public feed, our own file reader | M2 |
| `VoiceCaller` | Reads the six numbers of a claim to the shop's public number | Open | M2, or later: until then we phone the shop ourselves |
| `PayoutGateway` | The shop's account at Stripe (M2), transfers and the weekly payout (M5) | Stripe Connect | M2, M5 |
| `ShippingLabels` | Checks an address and says what a box costs (M3). Labels, tracking, asking USPS to collect (M4) | EasyPost | M3, M4 |
| `Alarm` | Makes a phone ring for a safety report, day and night | Open | M4 |
| `ReceiptReader` | Amount, date and name from a photo or a forwarded invoice | Open | M6 |
| `SalesFileReader` | Files from a register or an online store | Our own | M6 |
| `SalesSystem` | Orders of a shop's own store or register, by themselves | Shopify, Square | 1.2, exists |
| `BankFeed` | The lines and the balance of a shop's bank account, to look at | Stripe Financial Connections | 1.2, exists |
| `Geocoder` | A point on the map for an address | Open | M7 |
| `SmsSender` | Text messages | Twilio | After the registration. Until then it sends nothing |
| `TaxCalculator` | Tax at the customer's town | Open | When we file ourselves. Until then `orderTax` with the rows of `sales_tax_rate` |

A fake lives in `packages/core/src/testing`, so core's own tests can use it without a circular dependency, and `packages/testing` re-exports it for apps and adapters. Use-case tests run against fakes; adapter tests run against a real Postgres or the vendor's test mode.

Database tests read `DATABASE_URL`, create a temporary database each, and skip when it is not set.

## Data model

Defined in `db/migrations/0001` to `0008`, 147 tables. The core of it:

```
listing ──0..1── roastery ──< product ──< product_variant
   │                │
   │                ├──< roast_schedule, pickup_window, roastery_member
   │                └──< roastery_fee_assignment >── fee_plan ──< fee_rule
   ├──< listing_photo, notify_request, outbound_click_daily, listing_claim
   └── neighborhood

checkout ──< orders ──< order_item
   │           ├── promo_redemption >── promo_rule
   │           └── fee_snapshot, promo_snapshot (jsonb, frozen at purchase)
   └──< order_access_token

customer_roastery_link   (customer, roastery) → acquisition, first touch wins
points_policy, points_ledger
account ──< posting >── journal_entry
```

Key points:

- **Checkout vs order.** One checkout is one Stripe PaymentIntent. It holds one order per roastery. Fulfillment choice, shipping, tax, discount, fee, status, refund, and payout all belong to the order.
- **Listing vs roastery.** Every Chicagoland roastery has a `listing`. Joining creates a `roastery` and sets the listing to `orderable`.
- **Snapshots.** The fee rule and promo rule that applied are copied onto the order. Later rule changes never alter past settlements. The rates of a plan that a shop has are never edited either: a new rate is a new plan with a first day (FLOWS.md, part 7).
- **Auth tables** are owned by Better Auth. Our tables reference its user id as text.

### Added on 2026-12-23 and 24

Migration 0005 gives every page of version 1.0 its place: license, agreement, notice, staff invites, days off, photos, roasts and their limits, own-store lines, customer choices, shipments, reports, refunds, bank disputes, concerns, payouts and transfers, saved addresses, following, message settings, waitlists, questions and answers, outbox, idempotency keys, change log and switches, and the small ones that a list of every button brought up: `carrier_pickup` (USPS collects), `email_follow` (hearing before each roast without an account), `account_deletion`, `account_stop`, `email_change`, `our_staff`. `agreement_version` keeps each text of the agreement with its first day, and `email_off` who said “Stop these emails”: a fingerprint of the address, so it holds without an account and after one is deleted. `postage_payment` holds the small second payment when a pickup is shipped after all or a box goes out again. Migration 0006 does the same for the app and version 1.1: devices, taste, shelf, brews, regular orders, gifts (also one whose address the friend types later, `orders.waits_for_address`), news to followers, invites. One checkout may now hold two orders of one roastery (`order.part`), for "two trips". Wholesale is left out on purpose. What each step does is in `FLOWS.md`.

Migration 0007 is the owner's side, 0008 the problems and the numbers:

```
listing ──< listing_claim, access_request, page_change, listing_report
        ├── prepared_shop                       typed in by us, signed by the owner
        ├── opening_check                       “send it to us and open”, and our answer
        ├── details_check                       once a year: is this still right?
        └── listing_contact                     when we wrote, called or came by
roastery ──< roastery_member (owner, manager, staff, accountant), ownership_transfer
         ──< support_access                     an owner lets us look, for a time
         ──< store_link ──< store_change        their own store, read once a night
product  ──< product_roast_day, brew_recipe, product_set_item, price_change
counter_item, import_memory, roaster_machine

problem_report ──0..1── shop_question, carrier_claim, orders (the new bag, `replaces_order_id`)
batch_stop ──< batch_stop_order, batch_stop_step
own_problem, taste_answer, saved_answer

the numbers (closed to hb_system)
  what things cost   supplier, green_lot, coffee_made_of, coffee_loss, bag_cost, regular_cost, place_rate
  what came in       sales_total, imported_order ──< imported_order_line, wholesale_invoice
                     wholesale_customer ──< wholesale_taxed
  what went out      expense >── receipt, payee_memory, green_purchase
  the roaster        roast_batch, green_count, roasted_count, coffee_not_sold
  the plan           plan_event, bank_balance, goal, timeline_note, calendar_feed
  tax                sales_tax_rule, sales_tax_rate (both ours), tax_filing, tax_aside, tax_year
  the review         weekly_review ──< review_step, month_note
```

Twenty rules live in triggers or constraints, because a screen can forget them:

- `order_step_is_possible`: an order takes only the steps of `orders/transitions.ts`, and a roastery's login only those that belong to the roastery. When two people press in the same second, the later one meets the new status and is refused, so a cancelled order stays cancelled.
- `orders_new_bag_is_free`: a new bag for one that went wrong costs nothing, and it belongs to the payment and the roastery of the first one.
- `silence_is_yes_only_once`: a second question about the same delay cannot say that no answer means yes. The money goes back then.
- `fees_rise_with_notice`: a shop that has signed gets a higher fee 30 days after our letter, not sooner. `agreement_needs_notice` says the same for a new agreement.
- `opens_on_signed_plan`: a shop opens on the fee plan it signed, or on a cheaper one. `roastery_agreement` keeps what the page said about fees at that moment.
- `fee_rule_stays`: the rates of a plan that a shop has do not change.
- `listing_keeps_its_roastery`: a page that belongs to a roastery is not given to another one.
- `roastery_keeps_an_owner`: the last owner cannot leave.
- `points_are_there`: nobody spends more points than they have.
- `listing_waits_for_us`: a new name, address or phone waits in the first week after a claim.
- `staff_only_marks_stock`: staff may change one column of a coffee and not another.
- `blend_adds_up`: the parts of a blend make the whole.
- `sales_total_no_overlap`: a day of one place is counted once.
- `same_roastery`: a receipt, a lot or a customer of one roastery cannot be tied to a row of another.
- `link_name_stays`, `city_address_is_free`: an address that hangs on a counter never changes, and neither a shop nor a new city can take it.
- `orders_tax_has_a_rate`: an order with tax keeps the rate it was taxed at, so a refund gives back the right cents.
- `not_for_a_test_order`: a test order has no transfer, refund, label, points, ledger entry or report.
- `entry_sums_to_zero`: books that do not balance cannot be written. Checked when the transaction ends.
- `refund_within_payment`: all refunds of an order together are never more than what was paid for it, neither the coffee nor the postage nor a later postage payment. `orders_adds_up`: the parts of an order make its total.
- `roastery.takes_orders` is worked out by the database from the status, the owner's switch and our own pause (`held_because`). The owner can change only the switch.

### Pressed twice, or two people at once

A slow phone, two open windows, a customer who cancels while the shop presses a button. For each thing that must happen once, except one, something in the database holds it, and `situations.test.ts` tries it with two transactions at the same moment.

| What could happen twice | What stops it |
| --- | --- |
| The same request, the same event from Stripe | `idempotency_key`: the second one gets the first answer. What we send to Stripe and the label service carries the id of our own row as its key |
| A step after the order has moved on | `order_step_is_possible` |
| A refund | `refund_within_payment` locks the order while it adds up. `refund_once_for_a_report_idx`: a rule and one of us can decide a report in the same second, and it is paid once |
| A new bag for a report | `orders_new_bag_for_report_idx` |
| The roastery's money for an order, a week's payout | `order_transfer` has one row for each order, `payout_once` one for each shop, week and kind |
| Postage that is paid later | One open `postage_payment` for each order, and a pickup can be shipped after all, once |
| The $3.00 | Unique indexes on `promo_redemption` for account, email, card and address |
| Points used | `points_are_there` lets one purchase of a person wait for the other |
| Points of an order | `points_once_for_an_order_idx` |
| A label | One for each order, until it is cancelled or the box is back |
| A report | One open report for each bag and reason |
| A regular order | One for each coffee, grind and address (`subscription_once_idx`). One turn at a time waits for its day (`subscription_turn_open_idx`), and an order belongs to one turn |
| The last ready bag | `ready_quantity` cannot go below zero |
| The last place in a roast | Not in the database: the server locks the roast (`for update`) while it counts. If it is full after all, the customer gets the “cannot make it” choice |
| A batch on the scale | One batch 2 of a coffee in each roast |
| A stopped roast | One running `batch_stop` for each coffee, day and kind |
| A page | `listing_keeps_its_roastery` |
| “Tell me when”, a message | `waitlist_open_idx`, `message_sent.dedupe_key` |
| “Stop these emails”, the yearly question | `email_off_once_idx`, one `details_check` for each shop and year |

| Bags for a business, its invoice | One open invoice of a month for each business and roaster (`wholesale_bill_collects_idx`), one turn that waits for each regular order (`wholesale_order_turn_idx`) |

The locks need PostgreSQL's normal level, `read committed`: the one who waited then sees what the other one wrote. With `repeatable read` it would not.

**Looking holds nobody up.** `UnitOfWork` has two doors. `run` is for a change: its queries lock the rows that they are about to change. `look` is for a page or an email: the transaction is `read only`, so the database refuses every change, and a plugin takes the locks out of the same queries (`without-locks.ts`). A page waits for nobody, and nobody waits for a page. All readers in `packages/adapters/src/postgres/read` and the mail room go through `withLook`. Four things that begin with a `GET` do change something and say so where they are written: a page that notes that it was read (3.34), the first look at one's own invite link, a payment that we ask the payment company about, and the log line when one of us opens a shop's numbers.

**Two changes that wait for each other.** If one holds row A and wants B while the other holds B and wants A, PostgreSQL ends one of them after a second. `run` then begins it again from the start, three times at most (`side-by-side.test.ts`). That is safe because nothing of it was kept, and because a use case calls nobody outside while it runs. It should stay rare, so whoever changes something of a business holds the business first, and then the order, the account or the invoice (`hold` in `stores/wholesale.ts`).

### The books

Every movement of money is one `journal_entry` whose `posting` rows sum to zero. Fifteen accounts:

| Account | What stands on it |
| --- | --- |
| `stripe_clearing` | Money at Stripe |
| `our_bank` | Money that Stripe has paid out to us |
| `roastery_payable` | What we owe the roasteries |
| `sales_tax_for_shops` | Tax we set aside for the shops, while they file |
| `sales_tax_payable` | Tax we owe the state, once we file |
| `postage_payable` | Postage that customers paid, until the label is bought |
| `postage_difference` | What a label costs more than the customer paid (`postageFor`), and what the carrier corrects later because a box was heavier |
| `owed_to_customers` | A refund that came back because the card is closed, until it is paid another way |
| `points_liability` | Points nobody has used yet (1.1) |
| `commission_revenue` | Our commission |
| `carrier_claims` | What USPS paid back for lost boxes |
| `processing_fees` | What Stripe takes. The roasteries' share comes back in here |
| `promo_expense` | The $3.00 and points: we pay them |
| `refund_expense` | Refunds and new bags that we paid ourselves |
| `dispute_costs` | Bank disputes: fees and lost cases |

Dana's bag of Guji, $22.00 with $3.00 off and 33¢ tax, when it is paid: `stripe_clearing` +19.33, `promo_expense` +3.00, `roastery_payable` −16.95, `sales_tax_for_shops` −0.33, `commission_revenue` −4.40, `processing_fees` −0.65. Together zero.

The same bag was ground wrong. Dana takes her money: `stripe_clearing` −19.33, `promo_expense` −3.00, `roastery_payable` +16.95, `sales_tax_for_shops` +0.33, `commission_revenue` +4.40, `processing_fees` +0.65. She takes a new bag instead: `commission_revenue` +4.40, `roastery_payable` −4.40, and the shop pays the label. If the mail had lost it: `refund_expense` +22.00, `roastery_payable` −22.00, and we pay the label.

## Core flows

### 1. Quote and pay

1. Client sends the cart. The API groups lines by roastery and builds one draft order each.
2. For each order: resolve acquisition and first/repeat, compute shipping and tax (`orderTax`), call `commissionFor`, then evaluate promotions.
3. Create the `checkout` and its `orders`, and one PaymentIntent for the total.
4. Stripe may send an event twice, and not in order ([Stripe](https://docs.stripe.com/webhooks)). The id of each event goes into `idempotency_key` in the same transaction as its work, and the state is read from Stripe, not from the order of the events.
5. On the payment-succeeded webhook: mark the checkout paid and orders `placed` (until then they are `draft`), write ledger entries, enqueue outbox events (receipt email, roastery new-order alert).

### 2. Acquisition

- Look up `customer_roastery_link` by user id, else by email.
- None found, and the visitor came through the shop's short address (`roastery.link_name`, such as `/bluedoor`; the printed code adds `?q`) → create with source `roastery_qr` or `roastery_link`. The server remembers the visit in a signed cookie, so nobody can claim it by typing something into the address. `linkNameFor` makes the name once, when the page gets an owner. It never changes, because it is printed on cards and bags, and it is never one of our own words or a city (`link_name_stays`). Before a new city opens, its name is looked up among the short addresses. A list of its own customers that the roastery uploads (8.9) creates rows with source `roastery_list`, only for people who have no row there yet.
- None found otherwise → create with source `platform`.
- The QR landing page can create the link early from an email alone. When that email is later verified, the row gains the user id.
- `order_seq` is `first` when the customer has no earlier paid and not cancelled order at that roastery.

### 3. Fee

`commissionFor(data, { acquisition, orderSeq, at })` is a pure function. `data` holds the plans and the assignments of one roastery, loaded by `FeePlanReader`. It picks the plan at that time (default `standard`), then the matching rule, and returns a `FeeQuote`. The admin screen has a simulator that calls the same function.

### 4. First-order discount

Eligible when all hold: the rule is active; the order is platform-acquired and `first`; no earlier redemption at this roastery by the same user id, card fingerprint, or shipping-address hash. Amount is the rule amount, capped at the order's fee when `cap_to_platform_fee` is set. The roastery's payout is computed from the list price; the discount posts to `promo_expense`.

The card fingerprint is only known once a payment method is attached. Check account and address at quote time, then re-check with the fingerprint before confirming payment. If the re-check fails, re-quote without the discount and show the new total. **Open:** the exact Stripe confirmation flow that allows this.

The row in `promo_redemption` is written in this step, before the charge. Unique indexes on account, email, card and address let only one of two open windows have it; the other is quoted again without the discount (Web 2.5). `given_back_at` frees it when the order is cancelled, never paid, or replaced by a new checkout.

### 5. Fulfillment and payout

`draft → placed → scheduled → roasted → ready | shipped → fulfilled`, with `expired`, `cancelled` and `refunded` as exits. A draft was never paid: row-level security hides it from the roastery. Which step is allowed, by whom and until when is one table in `orders/transitions.ts`. The database holds the same steps as a second lock (`order_step_is_possible`), and a test compares the two. "Roasted" can be applied to every order in a roast batch at once. A box that comes back is `roasted` again: it goes out once more or waits for pickup. What the shop should have pressed by now is answered by `orders/overdue.ts`.

A transfer to the roastery's connected account is created when the order is fulfilled (handed over at pickup, or first carrier scan), using the checkout id as the transfer group. Payouts run weekly. Sales tax we set aside for a shop is a payout of its own, sent before the shop's return is due (`payout.kind = 'sales_tax'`). A refund is a partial refund on the PaymentIntent plus a transfer reversal if the transfer already happened. A refund can fail weeks later when the card is closed (`refund.failed`); then a person pays another way. A payout is never below zero, and what a roastery still owes waits for the next one.

**What a box costs and when it comes.** Pages show both before anybody has typed an address. Once a week a job asks the label service for each shop, to the middle of its market, one row for each weight (`shipping_estimate`). What a box weighs is worked out from its bags (`boxOf`), and the shop can correct it before it prints (7.12, `shipment.grams`). The carrier weighs every box and bills the label account what a label left out, so we round up. We carry the difference, and a shop whose boxes are often heavier gets a word from us. With the address the exact price is asked, and the customer pays the lower of the two (`postageFor`). The arrival days count from `roast.boxes_leave_at` in days on which mail is delivered, so not on Sundays and not on a `carrier_holiday` (`arrival`). The order keeps what was promised (`arrives_from`, `arrives_until`), and “three days late” counts from there.

### 5a. The same coffee again (version 1.1)

A regular order (`subscription`) is a wish with a yes to it. Each of its turns (`subscription_turn`) becomes a checkout and an order like every other one, so fees, tax, points, refunds and payouts know nothing about it.

1. `POST /checkouts` with `everyWeeks` is an ordinary checkout of one coffee. When it is paid, `settle` begins the regular order in the same transaction (`beginRegular`), with the card that Stripe kept and the words that stood beside the button.
2. `planNext` finds the roast of the next turn (`roastFor`) and writes it into the turn, with the hour at which it is charged. From that moment its bags count as taken in the roast (`openRoasts`). It runs again whenever a roast moves, a shop takes a break, or somebody changes something.
3. The day before, `tell` prices the turn with `priceBag` (the agreed price caps what is asked), makes its checkout, asks the bank to set the money aside (`PaymentGateway.setAside`) and writes the email.
4. When orders close, `close_roasts` first charges these turns (`PaymentGateway.take`) and then closes the list of the shop. The webhook places the order, as always.
5. Whatever is changed after step 3 lets the money go (message `let_go`) and asks anew, with the next round of the turn as its key.

Why the day before, and what else we looked at: `decisions/0019`.

### 5b. Businesses that buy 5 lb bags (version 1.2)

The rules are in `WHOLESALE.md`. It has its own tables (`company`, `wholesale_*`, migration 0037), its own part of the API and its own use cases (`use-cases/wholesale`), because almost nothing of an order in the shop fits: nobody pays before the roast, one invoice collects many orders, and the buyer is several people. What it shares are the roasts, the coffees, the tax (`orderTax`), the ledger, the payouts and the messages.

1. `placeBusinessOrder` makes one `wholesale_order` for each roaster and roast (`planOrders`). A first one is `asked`, every other one `placed`.
2. `wholesaleWentOut` moves it to `out`, freezes our share, and puts it on a `wholesale_bill`: ours for the month (`roastery_id` empty) or one of the roaster.
3. `business_bills` sends the invoices of a month that is over. `payBusinessBill` makes one payment at Stripe for ours, by card or bank transfer. The webhook books it: each roaster's part (`wholesale_bill_part`) is owed to it like the money of an order and leaves with the next payout.
4. What a roaster collects itself is in no ledger of ours. It is counted in its numbers all the same.

### 6. Guest email verification

Orders complete without verifying the email. The receipt contains a link backed by `order_access_token`. Opening it verifies the email, creates or finds the user, and attaches that email's checkouts and acquisition links to the account. Before that, signing in with the email shows none of it. The receipt also has an "I didn't place this order" link that detaches the email.

### 7. Catalog import

A roastery member starts a job with a store address or a CSV. The Shopify adapter reads the store's public product feed, keeps coffee products, maps size and grind options to variants, and creates products with status `draft`, keyed by the source handle so a re-import updates instead of duplicating. Nothing is published automatically. Files from Square, Squarespace, Wix, WooCommerce and spreadsheets go the same way after the owner has matched the columns once (`import_memory`).

### 8. Directory, lists and search

- Seeded from the research CSV. Addresses are geocoded once and mapped to a neighborhood.
- **Near** (`directory/near.ts`): straight-line miles between two points, so a page asks no map service. The points are `listing.lat`/`lng`, the middle of a `neighborhood`, and `postal_area`, a list of every ZIP code of the country. The name on the page is the neighborhood's, if the ZIP code belongs to one. Somebody who is signed in keeps a ZIP code (`customer_profile.default_postal_code`), everybody else has it only on their own device. “Use my location” is worked out on the device too: `GET /areas` gives the middle of every neighborhood and ZIP code of the market once, and the phone or browser picks the closest. The position is never sent, as the privacy policy says (11.10). On a first visit nobody knows an area: pages speak of the whole city (1.27, App 10.7), leave out distances, and keep the usual order. We do not ask on arrival, and we do not guess a neighborhood from the internet address, because it is often wrong. Search engines see the same page.
- **What stands first** (`catalog/in-order.ts`): ready bags, the freshest roast first; then the next roast; then the closest roaster; then the roaster's own order (`product.sort_order`). From 1.1 on a shop that missed its goals twice in a row stands behind the others (`behind`). Every list and every reply of the API uses it, so no page sorts by itself. It does not know what we earn, and there is no field for a paid place.
- **Taste** (`catalog/taste.ts`). A shop picks one of three tastes for each coffee. On an import `tasteFromWords` reads it from the shop's own words and asks when they do not decide (8.5). “Close in taste” (`closeInTaste`) is the same taste, decaf only for decaf, then shared tasting notes, the same country, the same roast, the closest price. For the swap on 3.15 only coffees of the same roastery whose roast is open. What somebody likes (App 8.8) is `likes`: the answer counts like three bags, a bag once, twice after “would buy again”, against its taste after “not for me”.
- **Search** (`catalog/search.ts`, `GET /search`). A city has some hundred coffees at most. The server searches the list it holds for the home page, without a search service. Beginnings are enough while somebody types, accents do not matter, and from five letters on one may be wrong. Recent searches stay on the device.
- `GET /out/:listingSlug` stores a raw `listing_event` (and a fast daily counter), then redirects to the roastery's site with `utm_source=hereabouts`.
- `notify_request` rows are emailed when the listing becomes `orderable`.
- A monthly job emails each listed roastery its views, outbound clicks, and notify requests.

### 9. Notifications

Every message, when it goes out, and every timed job are listed in `JOBS_AND_MESSAGES.md`, with the limits against misuse and how long we keep what. Domain events go to the outbox, then to pg-boss, then to channel adapters. Each notification has a kind (`transactional` or `marketing`) and a channel order. SMS uses a no-op sender until registration is approved, so the same code path works before and after.

### 10. Claiming a page

`nextClaimStep` (core, `directory/claims.ts`) gets what is known and answers what happens next: wait for the proof, show it to a person, ask the present owner, give the page, add somebody to the team, or refuse. When the page is given, one transaction makes the `roastery` as `page_only`, the first `roastery_member` as owner, and links the listing. The code is stored as a hash that no role but `hb_system` can read. Codes go only to addresses that were public before somebody claimed.

### 11. A problem, from “Send” to the ledger

`decideProblem` (core, `problems/handling.ts`) gets the kind, the amount, the photo, the dates and two counts (reports of this customer in 90 days, reports about this roast). It answers with a state, the remedies, and who pays. The API writes the report and, in the same transaction, the refund or the new order and its ledger lines. Safety kinds also write a `batch_stop` and an outbox row for the `Alarm`. Open questions to a shop and open choices of customers end by clock jobs that may run twice without harm.

### 12. The owner's numbers

- Sales on Hereabouts are never copied. They are read live from the orders (`app_order_amounts`, `app_order_bags`, `app_order_refunds`), without a name.
- Everything typed or uploaded is written as the person who did it, through the `user` actor. A file import runs inside that person's request or a job that carries their id, never as `system`.
- Monday at 7:00 in the roastery's time zone the worker runs as `numbers`: it reads the week, calls `business`, and writes a `weekly_review` with at most three `review_step` rows. If a place has no number yet, it asks for it instead (`number_missing`), and the review is written the moment the number is saved. In the same transaction the outbox gets the roastery and the week. The database refuses a message with an amount in it, because `hb_system` delivers the outbox. The email is put together when it is sent and is not stored.
- A late number makes a new edition of the review. The old one stays.
- Receipts that arrive by email wait in `receipt` until a person says yes.

## Being found: search engines and shared links (added 2026-12-24)

Search costs nothing and takes months. The first customers come from counters, but the base has to be there from the first public page on, because an address that search engines know should never change.

| Page | In search engines | Title (about 60 letters, the name first) |
| --- | --- | --- |
| Home (1.27, the page without an area) | Yes | Fresh coffee from Chicago roasters, with the roast date |
| Coffee (1.13) | Yes | Ethiopia Guji Hambela by Blue Door Roasters, $22 |
| Roastery (1.11) | Yes | Blue Door Roasters, Logan Square: coffees and roast days |
| A roastery that has not joined (1.15) | Yes | Halsted Street Coffee, Lincoln Park: hours, prices, website |
| Neighborhood (1.10) | Yes, from one roastery on | Coffee roasters in Logan Square, Chicago |
| The three tastes (1.6) | Yes | Fruity and bright coffee from Chicago roasters |
| How it works, help, policies, for roasteries (6.1) | Yes | |
| Ready now, this week, filters, search, the map | No. They name the list without filters as the real address | |
| The short address of a shop (1.12) | No. It names the roastery's page as the real address | |
| Bag, checkout, orders, account, every link in our emails, all pages of shops and admin, the test site | No | |

- **“No” means `noindex`**, sent as a header (`apps/web/proxy.ts`, with the list in `src/private-paths.ts`), and a sign-in or a key. Every page of a site without `PUBLIC_SITE=yes` says it, so a test site never stands in a result. `robots.txt` alone does not keep a page out: a blocked address can still show up in results ([Google](https://developers.google.com/search/docs/crawling-indexing/robots/intro.md.txt)).
- **One thing, one address.** Size and grind are choices on the page, not addresses. Each page names its own address (`rel="canonical"`).
- **An address never changes**, also when a name does. Words that we may want one day are kept free of shops (`OUR_PATHS`), a town's name alone is never a shop's address, and a new city cannot take an address that a shop has printed. If a person changes one by hand after all, the old one leads to the new one (301) for good.
- **Gone is not the same as sold out.** Sold out for the season: the page stays, says so, and shows what is close in taste (11.5). Archived: the page says so and is out of the index. It stays, because people have it in old emails. A shop that leaves: the same address, with the public facts again. A shop that wants to be removed: nothing is there any more (404) from the same minute on.
- **`sitemap.xml`** is made when somebody asks for it: the pages with “Yes” above, coffees only while they are on sale (`GET /v1/shop/addresses`).
- **Facts for machines.** A coffee page carries `Product` with one `Offer` for each size: name, picture, price, currency, on sale or not, and the roastery as the seller. Only a page where one can buy may have it ([Google](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing)). A roastery page carries its name, address, phone and hours (`LocalBusiness`, [Google](https://developers.google.com/search/docs/appearance/structured-data/local-business?hl=es)). Only what stands on the page, and no stars, because we have none.
- **The title and the description** (about 150 letters) say what, who and where, and the rhythm, never a date: “Roasts every Tuesday”. Results stay old for weeks. The sentences are in `apps/web/src/shop/found.ts`.
- **Shared links.** Every public page has a picture of 1200 × 630: the bag, the name, the next roast (App 9.17). The server draws it (`/picture/…`), and after each roast the page names another address for it (`?r=2027-04-20`), so nobody shares a date that is over.
- **Tested** in `apps/e2e/tests/found.spec.ts` with every row of the table: title, index or not, real address, picture. Before opening the city, the address list goes to Google Search Console and Bing (launch checklist).

## Testing

- Use cases against fakes. Money math and the pricing policy get table-driven tests.
- Repositories against a real PostgreSQL, one temporary database for each test file.
- Levels, fakes, limits and browsers: `PRINCIPLES.md`, parts 3 and 4.
- End to end in Playwright, with fakes for Stripe, email and labels: every situation of `FLOWS.md` that has website pages. These come first, because most of the product hangs on them:
  1. Guest buys one bag for pickup.
  2. Two roasteries in one cart, one pickup and one shipping.
  3. First-order discount applies once and not on a roastery-acquired order.
  4. QR visitor leaves an email, orders later on another device, fee is 0%.
  5. Roastery imports a catalog, publishes, receives an order.
  6. Roast batch marked roasted; customers are notified.
  7. Pickup by name, and with the code as fallback; payout statement matches the ledger.
  8. Shipping label, tracking, delivery.
  9. Problem report and partial refund of one order in a two-order checkout.
  10. Non-joined listing: notify request, then the roastery joins and the email goes out.
  11. An owner claims a page with a code, changes the hours, and cannot change the address in the first week.
  12. Two people claim the same page; the first owner is asked and answers.
  13. Staff mark a coffee as sold out and cannot change its price.
  14. “They could not find my bag”: the shop is asked, does not answer, the customer gets a new bag.
  15. A report about mold takes the batch off the page and rings the alarm; everybody who bought it is told once.
  16. Three questions, a typed week, the Monday review; an admin login gets “permission denied” on the same tables.
  17. Nobody presses “All roasted”: the shop is asked at 6:00 pm and when pickup starts, the order page says “not ready yet”, and a day later the customer takes the money back.
  18. A box comes back: the customer pays for a second try; another one says nothing, and the box waits at the shop as a pickup.
- Ledger invariant test: every journal entry sums to zero, and roastery statements equal the ledger.

## Open technical decisions

- Sales tax from $100,000 on. At launch our own rows in `sales_tax_rate` are enough, because only the towns of the shops count while the shops file. Once we file, a box is taxed at the customer's town: then the state's rate file, or a tax service.
- Map tiles and geocoder.
- The list of ZIP codes. [GeoNames](https://www.geonames.org/export/zip/) has one with a city and a point for each. It is free with a credit, so the credit has to stand somewhere on the site. Read the license again on the day it is loaded.
- Image storage and resizing.
- Stripe confirmation flow for the card-fingerprint re-check.
- Order number format.
- Who reads receipts from photos, and who makes the phone calls (claim code, safety alarm). Compare price, error rate, and what they keep.
- Reading register files: test with real exports from the first three shops before promising a name on the page.

## Markets (added 2026-11-12)

Chicago is a row in `market`, not an assumption in the code. `listing`, `roastery`, and `neighborhood` each carry `market_id`. A market has its own time zone, map center, currency, and the list of states its roasteries may ship to.

Opening a second city is data: insert a `market` row, load its neighborhoods and listings, set it `live`. What does not come for free and must be handled when it happens: sales tax rules for that state and shipping rules across state lines. Page 10.16 counts what is still missing.

What a visitor sees of it (Web 12.11): the first word of an address says the city, then the cookie `hb_place`, then our first city (`apps/web/src/server/visitor.ts`). A planned city is ours alone. “Say that Milwaukee opens soon” (10.16) sets `market.announced_at`: it stands on `/cities` as “Opening soon”, people can ask to hear when, and nothing of it can be opened. The way to `/cities` appears only when there is something to choose (`moreCities`).

Rules that keep this true:

- Times a customer sees are computed in the roastery's own `timezone`, never in the server's.
- Slugs are unique inside a market, so URLs carry the market: `/chicago/roasters/blue-door`.
- No query or constant names Chicago or Illinois. Tests insert a market explicitly.

## Security: row-level security (added 2026-11-12)

Row-level security (RLS) means the database itself decides which rows a query may see or change. If application code forgets a filter, the database still returns only what the actor is allowed.

- Three group roles, defined in `0003_row_level_security.sql` and `0008_numbers_and_problems.sql`. `hb_app` acts for a visitor, a customer, or a roastery team member. `hb_system` is our own trusted code: checkout, payment webhooks, the worker, admin tools. `hb_numbers` is the nightly job that prepares an owner's review: it reads amounts and dates and no name, address or email.
- **`hb_system` has no right on any table that holds an owner's numbers.** So no admin page and no support tool can show them by mistake. A test compares the list of tables with the list of rights.
- One of us can look at one roastery's numbers as the actor `support`, only while an owner's permission runs (`support_access`, until that evening; the database refuses more than a day), and can change nothing.
- The API logs in as a role that owns nothing and inherits nothing. Every unit of work goes through `withActor(db, actor, work)` in `packages/adapters/src/postgres/actor.ts` (or `withLook`, which can change nothing), which opens a transaction, switches to one of the three roles, and states who the actor is. A query outside it fails with "permission denied".
- The settings are transaction-local, so they cannot leak between requests on pooled connections, and they work behind a transaction-mode pooler.
- Columns that must never leave the server (a listing's contact email, the card fingerprint, a roastery's payment-account id, the hash of a claim code) are not granted to `hb_app` at all.
- Roastery staff may move an order along but cannot write its amounts or fees. Only `hb_system` can. Coffees, prices and roast days are for owners and managers; an accountant reads the numbers and nothing else.
- The ledgers (`journal_entry`, `posting`, `points_ledger`) are append-only for every role.
- Every new table enables RLS and declares its policies in the same migration. A test fails otherwise.

What each actor can do is spelled out as tests in `packages/adapters/test`: `rls`, `situations`, `owner-tools` and `numbers`.

Production setup, once, by the database owner:

```sql
create role hb_api login noinherit password '<generated>';
grant hb_app, hb_system, hb_numbers to hb_api;
```

`DATABASE_URL` uses `hb_api`. `MIGRATION_DATABASE_URL` uses the owner and is given only to the deploy step.

Limits, stated plainly. RLS here guards against mistakes in our own code: a missing filter, a wrong id, an endpoint that forgot a check. It does not help if the API's database password is stolen or an attacker can run arbitrary SQL, because the same login may switch to any of the three roles. Hiding fee columns from customers is done in the API layer, not by RLS, because customers and roastery staff share the `hb_app` role. Authentication, rate limits, input validation, and secret handling are separate work (M0 and M8).

### Logs and error reports (added 2026-12-24)

The privacy policy (11.10) says what we keep about a person. A log is kept too, so it holds none of it.

- A log line has the pattern of a route (`/v1/shop/stop/:token`), the method, the status and the time. It never has an address with its values (the links in our emails end in a key), an IP address, a cookie, or the values a database puts into its errors. `logSerializers` in `apps/api/src/app.ts` does this, and two tests try to break it. In your own log lines write ids, never a name, an email, an address or a code.
- Kept 30 days. Error reports to another company go through the same list before they leave.
- Stripe's script is loaded on the payment pages and nowhere else. Stripe would like it on every page, because it then sees more ([Stripe](https://docs.stripe.com/disputes/prevention/advanced-fraud-detection)). But then somebody who only looks around is watched too, and the policy says the opposite. If fraud becomes a problem, change the policy first, 30 days ahead.
- We measure an ad with a tag in its address (`utm_source`), never with a script of the company that shows it.
- A new column about a person needs a line in `JOBS_AND_MESSAGES.md`, part 5, and one in the policy, in the same change.

## Performance (added 2026-11-12)

Design choices:

- Most traffic is public reading (directory, roastery pages, coffee pages). Those pages are cached at the edge and revalidated when the roastery changes something; they do not hit the database per visit.
- The API is stateless, so more instances can be added. Slow or external work (email, labels, imports, payouts) goes through the outbox and the worker, never inside a request. One small exception, and why, stands in `JOBS_AND_MESSAGES.md`: the message to a quiet regular (15.8).
- Every list endpoint is paginated by key (`created_at`, `id`), never by offset.
- Each query names its own filter. RLS is the second lock, not the first.
- Indexes exist for every lookup the product runs and for every foreign key used in a join (`0002_markets_and_indexes.sql`).
- `orders.user_id` is a copy of `checkout.user_id`, kept true by two triggers. It lets "my orders" and the orders policy use an index directly.
- In policies, actor lookups are written `(select f())` and membership as `= any (array)`, so they run once per query and can use indexes.

Measured again on 2026-12-24, after the last change of that day. One machine, warm cache, no concurrent load: 3 markets, 2,000 roasteries, 120,000 sizes, 400,000 checkouts, 600,000 orders, and two years of an owner's numbers for every roastery (730,000 costs, 1.2 million orders from their own stores, 624,000 typed totals). Row-level security on, median of five, planning included:

| Query | Time |
| --- | --- |
| Customer: my last 20 orders, with no filter of its own | 1.8 ms |
| Customer: my last 20 orders, filtered | 1.0 ms |
| Roastery staff: last 50 orders, with no filter of its own | 2.2 ms |
| Roastery staff: open orders of the shop | 1.1 ms |
| Visitor: one roastery's published coffees and sizes | 4.5 ms |
| Owner: the amounts of one week's orders | 5.3 ms |
| Owner: a quarter for the sales tax sheet | 5.6 ms |
| Owner: costs of a year by kind | 2.5 ms |
| Owner: a year of orders from their own store, by week | 3.0 ms |
| Nightly job: one shop, one week | 2.4 ms |

The same queries take up to twice as long from one run to the next on this machine, so read them as “a few milliseconds”, not as exact values. The data and the queries are in `db/measure/`. Listings on the map and by name were measured on 2026-11-12 (0.3 and 2.1 ms, execution only) and have not changed.

The first version of the orders policy took 300 ms for the unfiltered customer query (a full scan of `orders`); the `user_id` copy and the array form fixed it. This is a query-plan check, not a load test. A load test with concurrent users belongs to M8.

Not needed yet, and where it would come from: read replicas (Neon), table partitioning for `orders` and `posting` (past tens of millions of rows), a spatial index (PostGIS) if map queries outgrow the latitude/longitude index, caching fee plans in memory.
