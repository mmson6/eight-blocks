# Eight Blocks: architecture

Status: v4, 2026-12-26, brought to what the code is. Why something is the way it is stands in `decisions/`, one page for each.

## Stack

| Concern | Choice |
| --- | --- |
| Monorepo | pnpm 12 + Turborepo, TypeScript 7, Biome |
| API | Fastify 5, REST under `/v1`. Each call is described once, in `packages/contracts` (Zod 4). The server, the website, the tests and `apps/api/openapi.json` read the same description (`decisions/0002`). A browser and a phone load only the addresses, from a file that `pnpm openapi` writes (`decisions/0029`) |
| DI | Awilix 14, only in `packages/backend/src/container.ts`: function factories by name, strict, singletons. Who asks and the transaction are arguments |
| Database | PostgreSQL, Kysely, plain SQL migrations |
| Jobs | Our own two tables: `outbox` for what follows a change, `job` for what happens at an hour (`decisions/0001`) |
| Auth | Better Auth 1.7: a code by email, a passkey, Google, Apple. Who works at which shop is our own table `roastery_member` |
| Web | Next.js 16, pages only. No rule and no database. It asks the API like an app would |
| Apps | React Native 0.88 with Expo SDK 58: one for customers and one for roasteries, each the same for Apple and Android (`MOBILE.md`, `decisions/0032`, `decisions/0037`). No rule and no price is worked out in them |
| Payments | Stripe Connect, separate charges and transfers. The platform is the merchant of record |
| Shipping labels | EasyPost |
| Email, calls | Resend, in and out. Twilio reads the numbers of a claim to a shop's phone. No text messages yet |
| Notices on phones | Our worker talks to Apple and Google directly (`decisions/0033`) |
| Files | Cloudflare R2: one bucket for photos, one that opens only with a link that runs out |
| Reading paper | Claude API: bag labels, receipts, invoices. Without a key the pages offer only typing |
| Tests | Vitest 5 on a real PostgreSQL, fast-check and Stryker for money, Playwright with axe |
| Hosting | Fly.io (web, api, worker), Neon (Postgres), Cloudflare R2 (files). `DEPLOY.md`, `decisions/0023` |

Not used: tRPC, ts-rest (archived), Drizzle, Testcontainers. By which principles we write the code, and why: `PRINCIPLES.md`.

## Layout

```
eightblocks/
  apps/
    api/        the HTTP server: one file of routes for each group of pages
    worker/     timed jobs and the outbox
    web/        Next.js: pages, frames, forms
    mobile/     the app for customers: React Native with Expo. It asks the API like the website does
    roasters/   the app for roasteries, on phones and on the tablet at a counter
    stage/      the API with fakes for the outside world and a clock that can be set. Its tests go over HTTP
    e2e/        Playwright: every situation in a browser, and the lists that say what was seen
  packages/
    core/       rules and use cases. No framework, no database, no clock
    adapters/   PostgreSQL, and one file for each company outside
    backend/    settings, the container, the mail room, the jobs: what the API and the worker share
    contracts/  every call of the API: address, who may, what goes in, what comes out
    emails/     every email
    words/      sentences that more than one place says: pages, emails, the API's texts for apps
    ui/         tokens, the kit and the charts of the website
    phone/      what both apps need: the kit, signing in, asking the API, what only a phone has
    testing/    a temporary database for each test file
  db/migrations/
  docs/
```

Dependency rule: `apps → adapters → core`. `core` imports nothing from Fastify, Kysely, Stripe, or Next.

## Modules in `core`

Twelve folders of `packages/core/src` are modules with a wall: `books` (what is written into the ledger), `business` (the owner's numbers), `catalog` (coffees, sets, taste, files of a shop), `directory` (listings, claims, places, followers), `orders` (the steps of an order, the bag, holds, delays), `points`, `pricing` (fees, discounts, tax on an order, refunds), `problems` (reports, questions to a shop, stopped roasts), `quality` (the scorecard), `regular` (regular orders), `shelf` (bags at home, setting up a shop) and `wholesale`. A module knows itself and `shared`, nothing else. `business` and `pricing` therefore cannot know each other: fees do not depend on an owner's numbers, and this is how it stays true.

They are pure functions that know no table and no clock. What joins them is a **use case** in `use-cases/`: it opens a transaction (`unit.run`, or `unit.look` when it only reads), asks the rules, writes, and puts what follows into the outbox. `core/live` is the small part of the rules that also runs in the browser, for pages that answer while somebody types.

A modular monolith: one API, one worker, one database. `scripts/check-boundaries.mjs` holds the walls, on every change.

## Ports

A port is an interface in `core` for something outside of it. Every one has a fake in `packages/core/src/testing`, a small working version in memory, and the stage runs the whole product with them.

| Port | What it does | Behind it |
| --- | --- | --- |
| `UnitOfWork` | A transaction in somebody's name, with everything a use case can ask the database (`Tx`) | PostgreSQL |
| `Clock` | Says what time it is | The system clock |
| `Secrets` | Chance, fingerprints, signed links, and a lock for keys that we hold for a shop | Node's crypto |
| `EmailSender` | Sends one email | Resend |
| `LetterBox` | Letters that come in, and what became of ours | Resend |
| `PaymentGateway` | Takes a payment, sets money aside, gives it back, answers a bank | Stripe |
| `SavedCards` | The cards somebody has kept | Stripe |
| `PayoutGateway` | The account of a shop, and what we send to it | Stripe Connect |
| `ShippingLabels` | Checks an address, says what a box costs, buys the label, tracks it, asks USPS to collect | EasyPost |
| `FileStore`, `Pictures` | Keeps photos and papers. Makes a clean picture out of what a phone sent | Cloudflare R2, sharp |
| `TheirStore`, `WebPages` | The public product list of a shop's own store, and its website, for the word of a claim | Their sites, never an address inside our own network |
| `Sheets` | Opens a CSV or an Excel file | Our own reader |
| `LabelReader`, `ReceiptReader` | Reads the label of a bag, a receipt, an invoice | Claude API |
| `PhoneCaller` | Reads the numbers of a claim to the shop's public number | Twilio |
| `Alarm` | Wakes one of us | Any pager that takes a message at an address (`ALARM_URL`) |
| `Geocoder` | A point on the map for an address | The Census Bureau |
| `SalesSystem` | Orders of a shop's own store or register, by themselves | Shopify (a key of the shop's own), Square (a yes on its page) |
| `BankFeed` | The lines and the balance of a shop's bank account, to look at | Stripe Financial Connections |
| `FeePlanReader` | Fee plans, and which shop has which | PostgreSQL |

Two more come when they are needed: text messages, once our registration is through, and tax at the customer's town, once we file ourselves.

**When a company does not answer**, its adapter throws `HelperSilent`, and `FLOWS.md`, part 6, says what people see. Nothing of ours is written before the call and nothing is lost after it: the row stands first (`refund` waiting, `shipment` buying), then we call with the id of the row as the key, then we write the answer. The outbox tries again after 1, 5, 30 minutes and so on, and rings after the last time. If it answers that we ask too fast, we wait the second that it names and go on. If it says that our plan is used up (`HelperSilent.until`), that is no try: it is asked every quarter of an hour, and one of us hears.

**When the database does not answer.** It starts again now and then, and a line can break. `packages/adapters/src/postgres/pool.ts` holds what follows from that:

| What waits | At most | Then |
| --- | --- | --- |
| For a connection | 5 s | `isDatabaseAway`: the API answers 503, and the website shows “Eight Blocks is not working right now” (11.6). It is no mistake of ours, so it stands on no list. The monitor outside rings about `/readyz` |
| One question of a page, with the time that it waits for rows of somebody else | 15 s | It is stopped, and it is a mistake of ours (10.30) |
| One question of a job | 5 minutes | The same |
| A transaction in which nothing happens | 1 minute | The database ends it, so nobody waits for its rows |
| The website for the API | 20 s | The page 11.6 |
| A button for the website | 75 s | “We cannot reach our server.” The next press has the same key, so nothing happens twice |
| A migration for a table that is in use | 3 s, twenty times | It lets the others through and tries again. After the last time the release stops, and the old one goes on |

A connection that breaks in the middle of a change fails that one call, and everything it had written is undone. `apps/stage/test/database-away.test.ts` cuts the line to see it.

Database tests read `DATABASE_URL`, create a temporary database each, and skip when it is not set.

## Data model

Defined in `db/migrations`, 189 tables. `TABLES.md` lists every column and is made from them. The core of it:

```
listing ──0..1── roastery ──< product ──< product_variant
   │                │
   │                ├──< roast_schedule, pickup_window, roastery_member
   │                └──< roastery_fee_assignment >── fee_plan ──< fee_rule
   ├──< listing_photo, notify_request, listing_claim
   └── neighborhood

checkout ──< orders ──< order_item
   │           ├── promo_redemption >── promo_rule
   │           └── fee_snapshot (jsonb, frozen at purchase)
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

the numbers (closed to eb_system)
  what things cost   supplier, green_lot, coffee_made_of, coffee_loss, bag_cost, regular_cost, place_rate
  what came in       sales_total, imported_order ──< imported_order_line
                     wholesale_customer ──< wholesale_taxed
  what went out      expense >── receipt, payee_memory, green_purchase
  the roaster        roast_batch, green_count, roasted_count, coffee_not_sold
  the plan           plan_event, bank_balance, goal, timeline_note, calendar_feed
  tax                sales_tax_rule, sales_tax_rate (both ours), tax_filing, tax_aside, tax_year
  the review         weekly_review ──< review_step, month_note
```

### Added while building (migrations 0009 to 0084)

| Migration | What it brought |
| --- | --- |
| 0009 sign in | The tables of the sign-in library with a role of their own (`eb_auth`), and `job` |
| 0010 to 0012 buying, after buying, a shop's day | Order numbers, `upload` for photos before anything is sent, who pays the next label, who picked a bag up |
| 0013, 0014 tools and money of a shop | What we do when their own store is silent. `posting.payout_id`: each line of the books says which payout paid it, so the coffee and its tax can leave separately. `listing_suggestion` |
| 0015, 0016 the numbers | `business_file`, and the moment from which one of us may look |
| 0017 leaving | A payment stays in the books when its customer is gone |
| 0018 the morning | `told`: what somebody has heard, by a fingerprint of the address, so nobody hears a thing twice |
| 0019 our books and theirs | `stripe_day`, and `journal_entry.ref`: what every movement of money is called at Stripe, so both lists can be compared line by line each night |
| 0020 to 0022 care | `trouble`, `listing_day`, `call_count`, and functions that throw old papers away without anybody of us reading them |
| 0023 to 0030 our own pages | A session knows when a passkey proved it (`auth_session.with_passkey_at`), and our doors open for 12 hours after it. Ready answers, both sides of a problem, `prepared_shop` as a copy that is not public, a new fee as a new row of the same `fee_plan.family` with a first day, letters about our terms, `OUR_PATHS` |
| 0031 to 0036 versions 1.1 and 1.2 for customers | Points held by an open checkout, turns of a regular order, `shop_standing`, one opinion for each person and coffee, `invite_use`, gifts, `market.announced_at` |
| 0037 wholesale | Fourteen tables of its own (part 5b below) |
| 0038 connections | `connection`, and its keys in a table of their own that only `eb_system` can open, `bank_line` |
| 0039 one word | `outbox.trace` and `message_sent.trace`: the word that a tap, its messages and its emails share |
| 0040 an invite stays | `staff_invite.taken_back_at`: an invite that was taken back still counts for the limit of a day, and its link says that it has ended |
| 0041 the owner of the tables | The login that owns the tables may work as `eb_system`, also where it is no superuser |
| 0042 two tables less | `outbound_click_daily` and `wholesale_invoice`, which nothing ever filled |
| 0043 did it go out | `wholesale_order.asked_out_at`: the shop was asked once whether a promised delivery went out, and from then on that turn holds up no other |
| 0044 our mistakes | `mistake`: one row for each fault of our own programs, however often it comes, without whom it hit |
| 0045 postage paid twice | A pickup may be mailed after all, become a pickup again and be mailed once more. The index that refused the second payment after the card was charged is gone |
| 0046 refunds that came back | When the bank sent a refund back, and who paid it how (`refund.other_way_how`). It counts as given in `refund_within_payment` and in the numbers of the owner |
| 0047 what is paid stands still | `checkout.paying_since` and `bank_asks`, `wholesale_bill.paying_since`: somebody pays it right now, and their bank has not answered yet. Until then nothing in it changes. `wholesale_bill.payment_try` counts how often an invoice was owed anew, and each time has one payment |
| 0048 two bags of one stop | The first bag and the one that came instead can both be of a roast that is stopped. The index that allowed one new bag for each payment and stop refused the second |
| 0049 part of a new bag | `refund.new_bag_id`: whose bags the money is for, when they came in place of others. `refund.look` 0: its new bag did not come. So a new order with two coffees can be given back in two parts, and never more than its own bags |
| 0050 somebody is really forgotten | A customer goes out of `order_event` when they leave, and no address stays in `message_sent`. Somebody of a shop always stands in `order_event` |
| 0051 a bag is settled once | `order_item.instead_of_id` and `money_back_bags`: what its customer has got for each bag, another one or money. `batch_stop_order.choice` “settled”: they had it before the roast was stopped |
| 0052 a day without its roast | `roast.off_because`: why a planned roast does not happen. The plan of a shop fills a day again that was only closed for a while, and never one that the shop called off or moved |
| 0053 whose a conversation is | A conversation about an order belongs to whoever has the order (`checkout_propagate_user_id`): from a guest to an account, from a mistyped address to the right one, from one account to another, and it stays when a stranger takes their address away |
| 0054 nobody who is gone | A row about a person points at their account (`…_person`). The database refuses one for an account that is gone, and an account does not go while there is one. So nothing that another window wrote in the same moment is left behind |
| 0055 signed again | Whoever buys a roastery, or comes back with one, signs the same version of the agreement once more. `signature_that_counts`: the one of the present owner |
| 0056 what a box measures | A label wants length, width and height since July 12, 2026. `shop_box`: what the boxes of a shop measure, for each weight. `shipment` keeps what stood on its label, and when we last heard of it (`heard_at`) |
| 0057 what the mail measured | USPS weighs and measures again, and takes the difference. `postage_correction`: one row for each of its bills. A shop whose labels are often wrong gets a word from us |
| 0058 two boxes | A label was called off and used all the same, beside the one that counts: nothing comes back for it, so it stands in the books again (`used_anyway_at`), and the history of the order says so (`second_box`) |
| 0059 a certificate ends | The day of the resale certificate of which a café and its roaster heard that it runs out (`wholesale_account.told_end_of`), so they hear it once for each certificate |
| 0060 nothing that nobody reads | Fifteen columns go that no program ever read, among them where a visitor came from and whether somebody takes milk. `packages/adapters/test/columns.test.ts` finds the next one |
| 0061 a set is no roast | A stop is for one coffee and one day. A set holds several, so each coffee in it is stopped by itself, and the database refuses a stop of the set |
| 0062 how a coffee looks | `product.color` and a picture of the bag without its background (`product_photo.cut_key`). In the app every coffee stands on a field of its own color (decision 0030) |
| 0063 the app makes mistakes too | What stops in an app on a phone is told by the app itself, and heard like a mistake in a browser |
| 0064 the shelf and the phone | The shelf counts nothing at night: `shelf_bag` keeps what was in a bag on one morning, and the rest is worked out when somebody looks. `device`: a phone that shows our notices ends with its sign-in. `notice`: what we told somebody there |
| 0065 somebody is at the counter | `arrival`: “I am here”, one ring for each person at each shop, gone with the day. `other_day`: other hours on one day. `orders.ready_by` and `roast.ask_again_at`: a new time for a late bag. `friend_pickup`: the page of somebody who picks up. `live_order`: the order on a lock screen (decision 0038) |
| 0066 the team and its devices | The second app. `shop_device`: a tablet that is on the team without being a person. `its_me`: ten minutes of more at that tablet. `phone_alert`, `on_vacation`, `device_day`: who hears what, and when not. `web_link`: a page of the website opened from the app. `shop_note`: what happened in the shop (decision 0039) |
| 0067 lists for several hands | `packed_bag`: one tick for each bag, seen on every device. `batch_in_work`: a batch between its two weights. `roast_order`, `roast_without`: the order in which a shop roasts, and a coffee that is sold out for one roast. A weight or a receipt can be corrected, and what it was before stays (decision 0040) |
| 0068 widgets of the team | What the widget of each phone was told the last time, and when. An iPhone lets our server wake an app two or three times an hour |
| 0069 a blend for one café | `cafe_batch`: a blend that only one café gets has no page here, and is roasted and weighed all the same |
| 0070 a shop for trying | One made-up shop for the people at Apple and Google who try the apps, in a city that nobody else sees. Its orders are test orders for every number (decision 0041) |
| 0071 amounts change in the middle | `roast_began`: how much of a coffee the plan wanted when its first batch went in. What is weighed or roasted stays, and only the rest is divided anew |
| 0072 a pickup in a wallet | `wallet_card`, `wallet_phone`: a pickup as a card at Apple and Google. What stands on it is made anew from the order each time (decision 0042) |
| 0073 a switch for the lock screen | The order on the lock screen has a switch of its own. It names a shop and a person |
| 0074 two roasts in one order | `order_item.said_roasted_at`: an undo takes back what the last tap has said, and not the bag of two days ago |
| 0075 what an order goes on without | `order_item.quantity` is what is in the order now, `left_out_bags` what it goes on without. Lists, stickers and the numbers of the shop count what somebody gets |
| 0076 what a bill gives back | Something comes off a bill that is paid already. The next one gives back its tax and our commission too, also when it has none itself |
| 0077 a bag from the shelf goes in the mail | A step more, “expired” to “roasted”: a bag that nobody came for waits for a box |
| 0078 a roast waits for the door | `roast.pickup_was`: the door is closed on that day, so the roast is ready at the next hour at which somebody can come. The planned hour stays written down |
| 0079 a report that nobody finished | A report without its photo ends after a week, without a word to a shop that never heard of it |
| 0080 a stopped roast at a café | `wholesale_order.roasted_on`: the day that stands on the bags, which finds them when a roast is stopped. `taken_out`: what a stop took out of an order |
| 0081 another way to get it | A regular order waits when the shop ends the way it came, and its owner reads why |
| 0082 a break with another end | `roastery.pause_changed_at`: a break can get another end without ending first |
| 0083 the bank of a former owner | A roastery is sold in the middle of a week: one payout for each period and each bank |
| 0084 one payout, also without a bank | A shop that has no bank yet gets one payout for each period, too, and never two |
| 0085 an index for every link | 125 of 324 links between tables had no index that knows every row. Writing an order takes 0.08 ms longer with them |

**What was promised on the day of the order stays.** `orders.city_rules` keeps how long a bag is held, when a box is late, until when a problem can be reported and how long a shop has to answer. If the city changes a number, the next order has it.

### Rules in the database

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
| The roastery's money for an order, a week's payout | `order_transfer` has one row for each order, `payout_once` one for each shop, week, kind and bank |
| Postage that is paid later | One open `postage_payment` for each order. Who begins again with another card ends the first try at Stripe (`giveUp`). If two payments go through after all, the second one goes back in the same transaction: money that has come in is written down, never refused |
| The $3.00 | Unique indexes on `promo_redemption` for account, email, card and address |
| Points used | `points_are_there` lets one purchase of a person wait for the other |
| Points of an order | `points_once_for_an_order_idx` |
| A label | One for each order, until it is cancelled or the box is back |
| A report | One open report for each bag and reason |
| A regular order | One for each coffee, grind and address (`subscription_once_idx`). One turn at a time waits for its day (`subscription_turn_open_idx`), and an order belongs to one turn |
| The last ready bag | `ready_quantity` cannot go below zero |
| The last place in a roast | Not in the database: the server locks the roast (`for no key update`) while it counts. If it is full after all, the customer gets the “cannot make it” choice |
| A batch on the scale | One batch 2 of a coffee in each roast |
| A stopped roast | One running `batch_stop` for each coffee, day and kind |
| A page | `listing_keeps_its_roastery` |
| “Tell me when”, a message | `waitlist_open_idx`, `message_sent.dedupe_key` |
| “Stop these emails”, the yearly question | `email_off_once_idx`, one `details_check` for each shop and year |
| Bags for a business, its invoice | One open invoice of a month for each business and roaster (`wholesale_bill_collects_idx`), one turn that waits for each regular order (`wholesale_order_turn_idx`) |

The locks need PostgreSQL's normal level, `read committed`: the one who waited then sees what the other one wrote. With `repeatable read` it would not. A look has no locks and waits for nobody, so there it is the other way round (below).

**A lock keeps changes of the same row apart, and nothing else.** Stores lock with `for no key update` (`forNoKeyUpdate()`). The stronger `for update` would also stop everybody who only writes a line that belongs to this row, such as a step in the history of an order. It is for rows that are about to be deleted.

**Looking holds nobody up.** `UnitOfWork` has two doors. `run` is for a change: its queries lock the rows that they are about to change. `look` is for a page or an email: the transaction is `read only`, so the database refuses every change, and a plugin takes the locks out of the same queries (`without-locks.ts`). A page waits for nobody, and nobody waits for a page. Its transaction is also `repeatable read`: all of its questions are answered as things stood at the first one, so a total fits the lines under it. All readers in `packages/adapters/src/postgres/read` and the mail room go through `withLook`. Four things that begin with a `GET` do change something and say so where they are written: a page that notes that it was read (3.34), the first look at one's own invite link, a payment that we ask the payment company about, and the log line when one of us opens a shop's numbers.

**Two changes that wait for each other, or that both write what can be there only once.** If one holds row A and wants B while the other holds B and wants A, PostgreSQL ends one of them after a second. And if two look, find nothing, and both write it, a unique index ends the later one. `run` then begins it again from the start, three times at most (`side-by-side.test.ts`). The second time it sees what the other one wrote, and gives the answer for that. That is safe because nothing of it was kept, and because a use case calls nobody outside while it runs. It should stay rare, so whoever changes something of a business holds the business first, and then the order, the account or the invoice (`hold` in `stores/wholesale.ts`).

### The books

Every movement of money is one `journal_entry` whose `posting` rows sum to zero. Fifteen accounts:

| Account | What stands on it |
| --- | --- |
| `stripe_clearing` | Money at Stripe |
| `our_bank` | Money that Stripe has paid out to us, less the refunds that one of us paid by hand |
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
3. Create the `checkout` and its `orders`, and one PaymentIntent for the total. **One thing has one PaymentIntent**: it is made with a key that names the thing (`checkout:…`, `postage:…`, `bill:…`), and then confirmed once for each card that somebody tries ([Stripe](https://docs.stripe.com/payments/payment-intents)). Two windows with two cards at the same moment get the same one, and Stripe lets only one of them pay it. A payment that has ended gets a successor, never a twin.
4. The id of the PaymentIntent is written down before a card is asked, so there is never a charge that we do not know of. `checkout.paying_since` says that the bank has not answered yet. Until then nothing in the checkout changes, and a job looks after a minute what became of it (`makeFollowPayments`).
5. Stripe may send an event twice, and not in order ([Stripe](https://docs.stripe.com/webhooks)). An event only makes us ask how the payment stands now, and what was done already is not done again. Whether their events reach us at all is asked every hour (`makeAskForLostNews`).
6. On the payment-succeeded webhook: mark the checkout paid and orders `placed` (until then they are `draft`), write ledger entries, enqueue outbox events (receipt email, roastery new-order alert).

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

The card fingerprint is only known once a card is typed. Account and address are checked when the bag is priced, and the card when somebody presses “Pay”: the token of the card fields tells its fingerprint before anything is charged (`PaymentGateway.look`). If the card has had the discount before, the total is quoted again without it (Web 2.5).

The row in `promo_redemption` is written in this step, before the charge. Unique indexes on account, email, card and address let only one of two open windows have it; the other is quoted again without the discount (Web 2.5). `given_back_at` frees it when the order is cancelled, never paid, or replaced by a new checkout.

### 5. Fulfillment and payout

`draft → placed → scheduled → roasted → ready | shipped → fulfilled`, with `expired`, `cancelled` and `refunded` as exits. A draft was never paid: row-level security hides it from the roastery. Which step is allowed, by whom and until when is one table in `orders/transitions.ts`. The database holds the same steps as a second lock (`order_step_is_possible`), and a test compares the two. "Roasted" can be applied to every order in a roast batch at once. A box that comes back is `roasted` again: it goes out once more or waits for pickup. What the shop should have pressed by now is answered by `orders/overdue.ts`.

The money of an order is released to the roastery when it is handed over, or at the first scan of the carrier (`order_transfer.released_at`). It leaves with the payout of the week. Sales tax we set aside for a shop is a payout of its own, sent before the shop's return is due (`payout.kind = 'sales_tax'`). A refund goes back to the card from our account at Stripe, and what the shop carries of it comes off its next payout. A refund can fail weeks later when the card is closed (`refund.failed`); then a person pays another way. A payout is never below zero, and what a roastery still owes waits for the next one.

**What a box costs and when it comes.** Pages show both before anybody has typed an address. Once a week a job asks the label service for each shop, to the middle of its market, one row for each weight (`shipping_estimate`). What a box weighs is worked out from its bags (`boxOf`), and the shop can correct it before it prints (7.12, `shipment.grams`). Since July 12, 2026 USPS takes no commercial label without length, width and height, and a wrong size is to cost $3.00 a box from 2027 on ([USPS](https://www.govinfo.gov/content/pkg/FR-2026-03-31/html/2026-06223.htm)). So a shop types once what its boxes measure, one for each weight (`shop_box`), and until then we guess (`USUAL_BOXES`). The carrier weighs and measures every box and bills the label account what a label left out ([EasyPost](https://support.easypost.com/hc/en-us/articles/360054382851-USPS-Automated-Package-Verification-APV)). We carry the difference (`postage_correction`, `labelCorrected`), and a shop to which it happens three times in 30 days gets a word from us. With the address the exact price is asked, and the customer pays the lower of the two (`postageFor`). The arrival days count from `roast.boxes_leave_at` in days on which mail is delivered, so not on Sundays and not on a `carrier_holiday` (`arrival`). The order keeps what was promised (`arrives_from`, `arrives_until`), and “three days late” counts from there.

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
- **Near** (`directory/near.ts`): straight-line miles between two points, so a page asks no map service. The points are `listing.lat`/`lng`, the middle of a `neighborhood`, and `postal_area`, a list of every ZIP code of the country. The name on the page is the neighborhood's, if the ZIP code belongs to one. It stays on their own device (cookie `eb_place`), also when somebody is signed in: we do not need to know it. “Use my location” is worked out on the device too: `GET /areas` gives the middle of every neighborhood and ZIP code of the market once, and the phone or browser picks the closest. The position is never sent, as the privacy policy says (11.10). On a first visit nobody knows an area: pages speak of the whole city (1.27, App 10.7), leave out distances, and keep the usual order. We do not ask on arrival, and we do not guess a neighborhood from the internet address, because it is often wrong. Search engines see the same page.
- **What stands first** (`catalog/in-order.ts`): ready bags, the freshest roast first; then the next roast; then the closest roaster; then the roaster's own order (`product.sort_order`). From 1.1 on a shop that missed its goals twice in a row stands behind the others (`behind`). Every list and every reply of the API uses it, so no page sorts by itself. It does not know what we earn, and there is no field for a paid place.
- **Taste** (`catalog/taste.ts`). A shop picks one of three tastes for each coffee. On an import `tasteFromWords` reads it from the shop's own words and asks when they do not decide (8.5). “Close in taste” (`closeInTaste`) is the same taste, decaf only for decaf, then shared tasting notes, the same country, the same roast, the closest price. For the swap on 3.15 only coffees of the same roastery whose roast is open. What somebody likes (App 8.8) is `likes`: the answer counts like three bags, a bag once, twice after “would buy again”, against its taste after “not for me”.
- **Search** (`catalog/search.ts`, `GET /search`). A city has some hundred coffees at most. The server searches the list it holds for the home page, without a search service. Beginnings are enough while somebody types, accents do not matter, and from five letters on one may be wrong. Recent searches stay on the device.
- **What a listing brings**: the page tells the server about a view, and about each click on their website, on the way there, and on a roaster nearby (`listing_event`), and nothing about where the visitor came from. Bots do not run it, so they are not counted. The link leads straight to the roastery's site and carries `utm_source=eightblocks` (`sent-by-us.ts`), so the owner sees us in their own numbers, too.
- `notify_request` rows are emailed when the listing becomes `orderable`.
- A monthly job emails each listed roastery its views, outbound clicks, and notify requests.

### 9. Notifications

Every message, when it goes out, and every timed job are listed in `JOBS_AND_MESSAGES.md`, with the limits against misuse and how long we keep what.

- **The outbox carries ids, never words.** A use case writes `{ email: "ready", about: { orderId } }` in the transaction of the change. The mail room (`packages/backend/src/mail`) reads what is true when the message leaves, writes the email with `packages/emails`, and says nothing if it is not true anymore.
- **Once.** `message_sent.dedupe_key` is written with the email, so a worker that dies in between sends nothing twice.
- **At night nobody is woken.** Between 9:00 pm and 7:00 am, city by city, only answers to something of that minute and dangers go out (`atOnce`).
- **What sells something** asks `email_off` first and carries the link that stops it, also as `List-Unsubscribe`.
- **Every timed job** is one entry of `JOBS` in `packages/backend/src/worker.ts`. A job may run twice: each asks inside its transaction whether there is still something to do.

### 9a. Our own pages (group 10)

Every call of ours goes through `oneOfUs`: signed in, on the list `our_staff`, and proven with a passkey in the last 12 hours. Each step for a customer or a shop asks why, and the line in `audit_log` stands in the transaction of the change, so nothing happens without it and nobody can edit it. What we type for a shop that has not signed is a `prepared_shop`, a copy that no public page reads. A listing that nobody has compared with the roastery's website yet is a `draft`.

### 10. Claiming a page

`nextClaimStep` (core, `directory/claims.ts`) gets what is known and answers what happens next: wait for the proof, show it to a person, ask the present owner, give the page, add somebody to the team, or refuse. When the page is given, one transaction makes the `roastery` as `page_only`, the first `roastery_member` as owner, and links the listing. The code is stored as a hash that no role but `eb_system` can read. Codes go only to addresses that were public before somebody claimed.

### 11. A problem, from “Send” to the ledger

`decideProblem` (core, `problems/handling.ts`) gets the kind, the amount, the photo, the dates and two counts (reports of this customer in 90 days, reports about this roast). It answers with a state, the remedies, and who pays. The API writes the report and, in the same transaction, the refund or the new order and its ledger lines. Safety kinds also write a `batch_stop` and an outbox row for the `Alarm`. Open questions to a shop and open choices of customers end by clock jobs that may run twice without harm.

### 12. The owner's numbers

- Sales on Eight Blocks are never copied. They are read live from the orders (`app_order_amounts`, `app_order_bags`, `app_order_refunds`), without a name.
- Everything typed or uploaded is written as the person who did it, through the `user` actor. A file import runs inside that person's request or a job that carries their id, never as `system`.
- Monday at 7:00 in the roastery's time zone the worker runs as `numbers`: it reads the week, calls `business`, and writes a `weekly_review` with at most three `review_step` rows. If a place has no number yet, it asks for it instead (`number_missing`), and the review is written the moment the number is saved. In the same transaction the outbox gets the roastery and the week. The database refuses a message with an amount in it, because `eb_system` delivers the outbox. The email is put together when it is sent and is not stored.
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
- **Gone is not the same as sold out.** Sold out for the season: the page stays, says so, and shows what is close in taste (11.5). Archived: the page says so and is out of the index. It stays, because people have it in old emails. A shop that leaves: the same address, with the public facts again. A shop that wants to be removed: nothing is there anymore (404) from the same minute on.
- **`sitemap.xml`** is made when somebody asks for it: the pages with “Yes” above, coffees only while they are on sale (`GET /v1/shop/addresses`).
- **Facts for machines.** A coffee page carries `Product` with one `Offer` for each size: name, picture, price, currency, on sale or not, and the roastery as the seller. Only a page where one can buy may have it ([Google](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing)). A roastery page carries its name, address, phone and hours (`LocalBusiness`, [Google](https://developers.google.com/search/docs/appearance/structured-data/local-business?hl=es)). Only what stands on the page, and no stars, because we have none.
- **The title and the description** (about 150 letters) say what, who and where, and the rhythm, never a date: “Roasts every Tuesday”. Results stay old for weeks. The sentences are in `apps/web/src/shop/found.ts`.
- **Shared links.** Every public page has a picture of 1200 × 630: the bag, the name, the next roast (App 9.17). The server draws it (`/picture/…`), and after each roast the page names another address for it (`?r=2027-04-20`), so nobody shares a date that is over.
- **Tested** in `apps/e2e/tests/found.spec.ts` with every row of the table: title, index or not, real address, picture. Before opening the city, the address list goes to Google Search Console and Bing (launch checklist).

## Testing

- Rules in milliseconds, each on its own (`packages/core`). Money math and the pricing policy get table-driven tests, and thousands of made-up orders.
- Use cases over HTTP, through the real API and a real PostgreSQL, with fakes only for the companies outside (`apps/stage`, `decisions/0007`). One temporary database for each test, copied from a template in a tenth of a second.
- Who may see and change which row, and two people at once: `packages/adapters/test`.
- Everybody at once: a crowd that throws dice lives through a month, and at the end every order is over and every cent is where it belongs (`apps/stage/test/busy.test.ts`).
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
- Map tiles: decided, not tried. The page draws them from `NEXT_PUBLIC_MAP_TILES_URL`, and without one it shows the pins on a plain ground. [Stadia Maps](https://stadiamaps.com/pricing/) fits best: its smallest plan for businesses is $20 a month, and it knows our pages by their address, so no key stands in them. The free tiles of OpenStreetMap [are not meant](https://operations.osmfoundation.org/policies/tiles/) for a shop.
- The list of ZIP codes (`postal_area`): `pnpm places` loads the one of [GeoNames](https://www.geonames.org/export/zip/), and our terms carry the credit it asks for. Read the license again on the day it is loaded.
- What only the real companies can show, before the first sale: `NEEDS_MIKE.md` lists every check in the test modes of Stripe, EasyPost, Resend and Square, and with the first real store at Shopify.
- Reading register files: test with real exports from the first three shops before promising a name on the page.

## Markets (added 2026-11-12)

Chicago is a row in `market`, not an assumption in the code. `listing`, `roastery`, and `neighborhood` each carry `market_id`. A market has its own time zone, map center, currency, and the list of states its roasteries may ship to.

Opening a second city is data: insert a `market` row, load its neighborhoods and listings, set it `live`. What does not come for free and must be handled when it happens: sales tax rules for that state and shipping rules across state lines. Page 10.16 counts what is still missing.

What a visitor sees of it (Web 12.11): the first word of an address says the city, then the cookie `eb_place`, then our first city (`apps/web/src/server/visitor.ts`). A planned city is ours alone. Before the first one opens, everybody sees one page that says so (`WORDS.md`, part 19), and one of us can already sign in and get the city ready: `apps/e2e/tests/day-one.spec.ts` walks from an empty database to an open city. “Say that Milwaukee opens soon” (10.16) sets `market.announced_at`: it stands on `/cities` as “Opening soon”, people can ask to hear when, and nothing of it can be opened. The way to `/cities` appears only when there is something to choose (`moreCities`).

Rules that keep this true:

- Times a customer sees are computed in the roastery's own `timezone`, never in the server's.
- Slugs are unique inside a market, so URLs carry the market: `/chicago/roasters/blue-door`.
- No query or constant names Chicago or Illinois. Tests insert a market explicitly.

## Security: row-level security (added 2026-11-12)

Row-level security (RLS) means the database itself decides which rows a query may see or change. If application code forgets a filter, the database still returns only what the actor is allowed.

- Three group roles, defined in `0003_row_level_security.sql` and `0008_numbers_and_problems.sql`. `eb_app` acts for a visitor, a customer, or a roastery team member. `eb_system` is our own trusted code: checkout, payment webhooks, the worker, admin tools. `eb_numbers` is the nightly job that prepares an owner's review: it reads amounts and dates and no name, address or email.
- **`eb_system` has no right on any table that holds an owner's numbers.** So no admin page and no support tool can show them by mistake. A test compares the list of tables with the list of rights.
- One of us can look at one roastery's numbers as the actor `support`, only while an owner's permission runs (`support_access`, until that evening; the database refuses more than a day), and can change nothing.
- The API logs in as a role that owns nothing and inherits nothing. Every unit of work goes through `withActor(db, actor, work)` in `packages/adapters/src/postgres/actor.ts` (or `withLook`, which can change nothing), which opens a transaction, switches to one of the three roles, and states who the actor is. A query outside it fails with "permission denied".
- The settings are transaction-local, so they cannot leak between requests on pooled connections, and they work behind a transaction-mode pooler.
- Columns that must never leave the server (a listing's contact email, the card fingerprint, a roastery's payment-account id, the hash of a claim code) are not granted to `eb_app` at all.
- Roastery staff may move an order along but cannot write its amounts or fees. Only `eb_system` can. Coffees, prices and roast days are for owners and managers; an accountant reads the numbers and nothing else.
- The ledgers (`journal_entry`, `posting`, `points_ledger`) are append-only for every role.
- Every new table enables RLS and declares its policies in the same migration. A test fails otherwise.

What each actor can do is spelled out as tests in `packages/adapters/test`: `rls`, `situations`, `owner-tools` and `numbers`.

- A fourth role, `eb_auth`, owns nothing either and sees only the tables of the sign-in library (migration 0009). The library opens its own connections and cannot switch roles, so the login holds this one all the time.

Production setup, once, by the database owner, after the first migration (`DEPLOY.md`):

```sql
create role eb_api login noinherit password '<generated>';
grant eb_app, eb_system, eb_numbers to eb_api with inherit false, set true;
grant eb_auth to eb_api with inherit true;
```

`DATABASE_URL` uses `eb_api`. `MIGRATION_DATABASE_URL` uses the owner and is given only to the deploy step.

Limits, stated plainly. RLS here guards against mistakes in our own code: a missing filter, a wrong id, an endpoint that forgot a check. It does not help if the API's database password is stolen or an attacker can run arbitrary SQL, because the same login may switch to any of the roles. Hiding fee columns from customers is done in the API layer, not by RLS, because customers and roastery staff share the `eb_app` role. Authentication, rate limits, input validation, and secret handling are separate work (M0 and M8).

### Logs and error reports (added 2026-12-24)

The privacy policy (11.10) says what we keep about a person. A log is kept too, so it holds none of it.

- **One line for each call:** the pattern of the route (`/v1/shop/stop/:token`), the method, the status, how long it took, how often it asked the database, and the word that everything of this tap shares (`trace`). The website makes that word, the API passes it on to the database, the outbox keeps it, and the worker writes it beside every message it sends. So one search follows a tap to its email (`packages/adapters/src/trace.ts`).
- It never has an address with its values (the links in our emails end in a key), an IP address, a cookie, or the values a database puts into its errors. `logSerializers` in `apps/api/src/server.ts` does this, two tests try to break it, and `apps/stage/test/watch.test.ts` reads the log of a whole day for names. In your own log lines write ids, never a name, an email, an address or a code.
- Fly.io keeps the log for 7 days, and the policy promises 30 at most. No error report goes to another company.
- **What breaks is also a row** (`mistake`, page 10.30, `decisions/0025`). The API, the worker, the server of the website (`instrumentation.ts`), the browser (`watch-mistakes.tsx`) and both apps (`packages/phone/api/mistakes.ts`, also what has closed one of them the last time) tell it, and `packages/core/src/shared/mistake.ts` takes out of its words what could belong to somebody before it is kept. So “we already know about it” is true.
- Stripe's script is loaded on the payment pages and nowhere else. Stripe would like it on every page, because it then sees more ([Stripe](https://docs.stripe.com/disputes/prevention/advanced-fraud-detection)). But then somebody who only looks around is watched too, and the policy says the opposite. If fraud becomes a problem, change the policy first, 30 days ahead.
- What an ad brought is what it cost, divided by the new customers of those weeks (page 10.29). No script of the company that shows it, and no cookie of ours that says who came through it.
- A new column about a person needs a line in `JOBS_AND_MESSAGES.md`, part 5, and one in the policy, in the same change.

### Headers (added 2026-12-26)

- **A page runs only our own scripts.** `apps/web/proxy.ts` makes a word for each answer, and only scripts that carry it run (`script-src 'nonce-…' 'strict-dynamic'`). The addresses it may load from, open in a frame or send to are listed in `apps/web/src/content-policy.ts`: ours, our pictures, the map, and Stripe and Link where somebody pays. No page of ours can stand in a frame of somebody else. A new service in the browser needs a line there, and the browser tests fail without it, because every breach of the rule fails a test.
- `Strict-Transport-Security` for two years with all subdomains, `X-Content-Type-Options`, a short `Referrer-Policy`, and a `Permissions-Policy` that leaves only the camera (a photo of a receipt) and the place (“near me”) to our own pages.
- No `Cross-Origin-Opener-Policy`: Stripe's own forms open a window and need an answer from it ([Stripe](https://docs.stripe.com/connect/get-started-connect-embedded-components)).
- An answer of the API is never kept by a browser or a server in between (`Cache-Control: no-store`). The website keeps two things for an hour: the picture that others show beside a shared link, and the calendar of a shop’s dates (Web 16.1), that one only in the program that reads it.

### A page in another language (added 2026-12-26)

We write English only, and many people in a big city let their browser translate a page. Then a browser takes our texts out of the page and puts its own there, and React goes on writing into the ones that nobody sees ([React, issue 11538](https://github.com/facebook/react/issues/11538)). A button said “Add to bag, $22.00” for a bag of $52.00, and that is worse than a page that breaks. `apps/web/src/browser/translated.ts` leads React to the text that stands there now, for the way of Chrome and for the way of Safari. `translated.spec.ts` buys on such a page. What breaks there is not told as a mistake of ours (10.30).

### A page that is not ready yet (added 2026-12-27)

A page of ours is there before its scripts, on a slow phone by some seconds. Whoever typed their email in that time and pressed the button lost both: a button did nothing, and a form without its script sent itself to the same page, with the email in the address. The first run in Safari's engine found it, because it is slower there. Now a few lines stand in the page itself (`apps/web/src/browser/early-script.ts`, with the word of the answer, see “Headers”). They remember what was typed and what was pressed last, and `catch-up.tsx` does it once, as soon as the page can. Links, and forms with an `action`, work without a script and are left alone. A new form needs nothing for it. `early.spec.ts` holds the scripts back and types.

## Performance (added 2026-11-12)

Design choices:

- Most traffic is public reading (directory, roastery pages, coffee pages). No page is cached: each asks the API. **The API keeps one thing for ten seconds: what the shops of a city sell** (`city-menu.ts`, `decisions/0028`), because every list needs all of it. The page of a coffee, the page of a shop, the bag and the checkout read their own coffees anew, so there a price or a place in a roast is never old. When visits grow further, the pages of the directory are the next to keep for a minute. They need an answer without the visitor's session then, which is why the API already separates what everybody sees from what only you see.
- **The API and the database stand in the same region.** A call asks the database 10 to 100 times, one question after the other, because one transaction is one connection. At half a millisecond for each that is nothing; across the country it would be seconds.
- A list asks as often for fifty rows as for five. `watch.test.ts` fails otherwise.
- `withActor` and `asSystem` remember which role is on, and a shop is read once in a transaction, so a call that needs both sides does not pay for the change each time.
- The API is stateless, so more instances can be added. Slow or external work (email, labels, imports, payouts) goes through the outbox and the worker, never inside a request. One small exception, and why, stands in `JOBS_AND_MESSAGES.md`: the message to a quiet regular (15.8).
- Every list endpoint is paginated by key (`created_at`, `id`), never by offset.
- Each query names its own filter. RLS is the second lock, not the first.
- Every link between two tables has an index that knows every row (`schema.test.ts`), because PostgreSQL follows each of them when a row goes. So has every question that the product asks often: found on 2026-12-31 with every table full and all questions of the server tests (`0085`).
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

Whole calls, measured on 2026-12-26 on this machine with two years of an owner's numbers, from the request to the answer:

| Call | Questions to the database | Time |
| --- | --- | --- |
| The first page of the shop | 27 | 20 to 40 ms |
| A list of coffees | 14 | 15 to 30 ms |
| “Today” of a shop | 60 | 40 to 50 ms |
| One roast with its orders | 67 | 50 ms |
| The shelf of a customer | 20 | 260 ms |
| The week, the month, sales of an owner | 30 to 105 | 230 to 350 ms |
| All others | 6 to 33 | 11 to 50 ms |

The first version of the orders policy took 300 ms for the unfiltered customer query (a full scan of `orders`); the `user_id` copy and the array form fixed it. This is a query-plan check, not a load test. A load test with many people at once has to run on the real servers (`DEPLOY.md`, step 9).

How many calls one API answers, measured on 2026-12-28 with four visitors that never pause, the API, its database and the visitors on two small cores (`pnpm --filter @eightblocks/stage measure 100`):

| Open shops in the city | Before | With the menu kept for ten seconds |
| --- | --- | --- |
| 3 | 103 a second | 224 |
| 50 | 24 | 181 |
| 100 | 12 | 147 |
| 300 | 4 | 73 |

Not needed yet, and where it would come from: read replicas (Neon), table partitioning for `orders` and `posting` (past tens of millions of rows), a spatial index (PostGIS) if map queries outgrow the latitude/longitude index, caching fee plans in memory.
