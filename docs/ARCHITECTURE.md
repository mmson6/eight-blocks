# Eight Blocks: architecture

What the system is made of, as it is. By which principles we write it, and what stops us: `PRINCIPLES.md`. Why something is the way it is: `decisions/`, one page for each.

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
| Tests | Vitest 5 on a real PostgreSQL, fast-check and Stryker for money, Playwright with axe (`PRINCIPLES.md`, parts 3 and 4) |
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

Twelve folders of `packages/core/src` are modules with a wall: `books` (what is written into the ledger), `business` (an owner's numbers), `catalog` (coffees, sets, taste, files of a shop), `directory` (listings, claims, places, followers), `orders` (the steps of an order, the bag, holds, delays), `points`, `pricing` (fees, discounts, tax on an order, refunds), `problems` (reports, questions to a shop, stopped roasts), `quality` (the scorecard), `regular` (regular orders), `shelf` (bags at home, setting up a shop) and `wholesale`. A module knows itself and `shared`, nothing else. So `business` and `pricing` cannot know each other: our fees do not depend on an owner's numbers, and this is how it stays true.

They are pure functions that know no table and no clock. What joins them is a **use case** in `use-cases/`: it opens a transaction (`unit.run`, or `unit.look` when it only reads), asks the rules, writes, and puts what follows into the outbox. `core/live` is the small part of the rules that also runs in the browser, for pages that answer while somebody types.

One API, one worker, one database: a modular monolith. `scripts/check-boundaries.mjs` holds the walls.

## Ports

A port is an interface in `core` for something outside of it. Each has a fake in `packages/core/src/testing`, a small working version in memory, and the stage runs the whole product with them.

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

**When a company does not answer**, its adapter throws `HelperSilent`, and `FLOWS.md`, part 6, says what people see. Our row stands first (`refund` waiting, `shipment` buying), then we call with the id of the row as the key, then we write the answer. So nothing is lost and nothing happens twice. The outbox tries again after 1, 5, 30 minutes and so on, and rings after the last time. If our plan there is used up (`HelperSilent.until`), that is no try: it is asked every quarter of an hour, and one of us hears.

**When the database does not answer** (`packages/adapters/src/postgres/pool.ts`):

| What waits | At most | Then |
| --- | --- | --- |
| For a connection | 5 s | `isDatabaseAway`: the API answers 503, and the website shows “Eight Blocks is not working right now” (11.6). It is no mistake of ours, so it stands on no list. The monitor outside rings about `/readyz` |
| One question of a page, with the time that it waits for rows of somebody else | 15 s | It is stopped, and it is a mistake of ours (10.30) |
| One question of a job | 5 minutes | The same |
| A transaction in which nothing happens | 1 minute | The database ends it, so nobody waits for its rows |
| The website for the API | 20 s | The page 11.6 |
| A button for the website | 75 s | “We cannot reach our server.” The next press has the same key, so nothing happens twice |
| A migration for a table that is in use | 3 s, twenty times | It lets the others through and tries again. After the last time the release stops, and the old one goes on |

A connection that breaks in the middle of a change fails that one call, and everything it had written is undone (`database-away.test.ts`).

## Data model

`db/migrations/0001_the_database.sql` makes all of it, table by table, with constraints, indexes, rights and policies, and with the reason wherever one is not plain. `TABLES.md` lists every column and is made from it. What holds it together:

- **Checkout and order.** A `checkout` is one payment. It holds one `orders` row for each roastery. How somebody gets it, shipping, tax, discount, fee, refund and payout belong to the order.
- **Listing and roastery.** Every roastery of a city has a `listing`. Joining makes a `roastery` and ties the two.
- **Customer.** One row of `customer` for each person, with an account or without one. `customer_roastery_link` keeps who brought them to a shop: first touch wins.
- **Snapshots.** The fee rule, the tax rate and the promises of the city (`orders.city_rules`) are copied onto the order. Later changes never alter it. A new rate is a new plan with a first day.
- **The numbers of an owner** (`sales_total`, `expense`, `green_lot`, `weekly_review` and the tables beside them) are closed to our own code (`eb_system`). Sales on Eight Blocks are never copied there; they are read live, without a name.
- **Auth tables** belong to Better Auth. Ours point to its user id as text.

### Rules in the database

These live in triggers or constraints, because a screen can forget them:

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

For each thing that must happen once something in the database holds it, except one, and `situations.test.ts` tries it with two transactions at the same moment.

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

- **Changes** (`unit.run`) run at PostgreSQL's normal level, `read committed`: whoever waited for a lock sees what the other one wrote. Stores lock with `for no key update`, so nobody is stopped who only writes a line that belongs to the row.
- **Looks** (`unit.look`, `withLook`) are `read only` and `repeatable read`. A plugin takes the locks out of the same queries (`without-locks.ts`). A page waits for nobody, and its total fits the lines under it. Four calls that begin with `GET` do change something, and say so where they are written.
- **Two changes that wait for each other,** or that both write what can be there only once: PostgreSQL ends one, and `run` begins it again, three times at most (`side-by-side.test.ts`). That is safe because nothing of it was kept and a use case calls nobody outside while it runs. Whoever changes something of a business holds the business first (`hold` in `stores/wholesale.ts`).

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

The same bag was ground wrong. Dana takes her money: every line once more with the other sign. She takes a new bag instead: `commission_revenue` +4.40, `roastery_payable` −4.40, and the shop pays the label. If the mail had lost it: `refund_expense` +22.00, `roastery_payable` −22.00, and we pay the label.

## Core flows

The situations themselves stand in `FLOWS.md`. This is how the code carries them.

### Paying

1. The bag becomes one draft order for each roastery: who brought the customer and whether it is their first order there, shipping, tax (`orderTax`), our share (`commissionFor`), then discounts.
2. **One thing has one PaymentIntent.** It is made with a key that names the thing (`checkout:…`, `postage:…`, `bill:…`) and confirmed once for each card that somebody tries. Two windows get the same one, so only one of them can pay it ([Stripe](https://docs.stripe.com/payments/payment-intents)).
3. Its id is written down before a card is asked, so there is never a charge that we do not know of. `checkout.paying_since` says that the bank has not answered yet; until then nothing in the checkout changes, and a job looks after a minute (`makeFollowPayments`).
4. An event from Stripe may come twice and in any order, so it only makes us ask how the payment stands. Paid: the orders become `placed`, the ledger and the outbox are written. Whether their events reach us at all is asked every hour (`makeAskForLostNews`).
5. The page of payment loads the script of Stripe, and our server gets a word that stands for the card, never its number.

**Who brought the customer.** No link to this shop yet, and they came through its short address (`roastery.link_name`, or the printed code) or stand on its own list: `roastery_qr`, `roastery_link`, `roastery_list`. Otherwise `platform`. The server remembers the visit in a signed cookie. `commissionFor` takes that, first or repeat, and the day, and answers with the fee. Our page about fees has a simulator that asks the same function.

**The first-order discount** is given once at each shop for each account, email, card and address. The card is known only when somebody presses “Pay”: its token tells the fingerprint before anything is charged, and the total is quoted again if the card has had it. `promo_redemption` is written before the charge, and its unique indexes let only one of two windows have it.

### From paid to paid out

`orders/transitions.ts` is the one table of steps, and the database holds the same (`order_step_is_possible`); a test compares them. What the shop should have pressed by now is answered by `orders/overdue.ts`.

The money of an order is released when it is handed over, or at the first scan of the carrier (`order_transfer.released_at`), and leaves with the payout of the week. The sales tax that we set aside is a payout of its own. What a shop carries of a refund comes off its next payout, which is never below zero. A refund can fail weeks later because the card is closed; then a person pays another way.

**What a box costs.** Pages show postage and days before anybody has typed an address: once a week a job asks the label service for each shop, one row for each weight (`shipping_estimate`). With the address the exact price is asked, and the customer pays the lower of the two (`postageFor`). The weight comes from the bags (`boxOf`), the size from what the shop typed once (`shop_box`), because USPS wants both on every label. What the carrier corrects later we carry (`postage_correction`), and a shop to which it happens three times in 30 days gets a word from us. The order keeps what was promised (`arrives_from`, `arrives_until`).

### Regular orders, and businesses

A regular order (`subscription`) is a wish with a yes to it. Each of its turns becomes a checkout and an order like every other one, so fees, tax, points, refunds and payouts know nothing about it. `planNext` finds the roast of the next turn. The day before, `tell` prices it, asks the bank to set the money aside and writes the email. When orders close, `close_roasts` charges these turns first and then closes the list of the shop. Whatever is changed in between lets the money go and asks anew (`decisions/0019`).

A business pays one invoice for many orders after they came, and is several people. So it has its own tables (`company`, `wholesale_*`), calls and use cases, and shares the roasts, the coffees, the tax, the ledger, the payouts and the messages. Its rules: `WHOLESALE.md`. What a roaster collects itself is in no ledger of ours, and counted in its numbers all the same.

### Guests, claims, problems

- **A guest** pays without proving the email. The receipt has a link (`order_access_token`), and opening it proves it: the account is found or made, and the orders and links of that email join it. Before that, signing in shows none of it. A second link there takes the email off an order that somebody did not place.
- **Claiming a page:** `nextClaimStep` gets what is known and answers what comes next: wait for the proof, show it to a person, ask the present owner, give the page, add somebody to the team, or refuse. Codes go only to addresses that were public before. The code is kept as a hash that only `eb_system` can read.
- **A problem:** `decideProblem` gets the kind, the amount, the photo, the dates and two counts, and answers with the remedies and who pays. The report, the refund or the new order, and their ledger lines are one transaction. A safety kind also writes a `batch_stop` and wakes one of us.
- **Importing coffees:** the public list of a Shopify store, or a file whose columns the owner matched once (`import_memory`). Everything comes in as a draft, keyed by its name in the source, so a second time changes instead of doubling.

### Lists and search

- **Near** (`directory/near.ts`): straight-line miles between the shop and the middle of a neighborhood or ZIP code. The area stays on the visitor's own device (cookie `eb_place`), and “Use my location” is worked out there too: our server never gets the position. On a first visit nobody knows an area, so pages speak of the whole city and leave out distances.
- **What stands first** (`catalog/in-order.ts`): ready bags, the freshest first; then the next roast; then the closest; then the roaster's own order. A shop that missed its goals twice in a row stands behind the others. Every list uses it. It does not know what we earn, and there is no field for a paid place.
- **Taste** (`catalog/taste.ts`): one of three for each coffee. `closeInTaste` is the same taste, decaf only for decaf, then shared notes, country, roast and price. `likes` says what somebody likes, from their answer, their bags and “would buy again”.
- **Search** (`catalog/search.ts`) looks through the list that the server holds for the home page, without a search service. Beginnings are enough, accents do not matter, and from five letters on one may be wrong.
- **What a listing brings:** a view, a click on their website, on the way there, on a roaster nearby (`listing_event`), and nothing about where the visitor came from.

### Messages and jobs

`JOBS_AND_MESSAGES.md` lists every message and every timed job.

- **The outbox carries ids, never words.** The mail room (`packages/backend/src/mail`) reads what is true when the message leaves, and says nothing if it is not true anymore. `message_sent.dedupe_key` is written with the email, so nothing goes out twice.
- **At night nobody is woken** (9:00 pm to 7:00 am, city by city), except by an answer to something of that minute and by dangers (`atOnce`).
- **What sells something** asks `email_off` first and carries the link that stops it.
- **Every timed job** is one entry of `JOBS` in `packages/backend/src/worker.ts`, and may run twice: it asks inside its transaction whether there is still something to do.

### Our own pages, and an owner's numbers

Every call of ours goes through `oneOfUs`: signed in, on the list `our_staff`, and proven with a passkey in the last 12 hours. Each step asks why, and its line in `audit_log` stands in the transaction of the change. What we type for a shop that has not signed is a `prepared_shop`, which no public page reads.

Everything that an owner types or uploads is written as that person, never as `system`. On Monday at 7:00 in the time zone of the shop the worker runs as `numbers`, reads the week and writes a `weekly_review` with at most three steps. The outbox gets the shop and the week and no amount, and the database refuses one. A late number makes a new edition of the review.

## Being found: search engines and shared links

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

- **“No” means `noindex`**, sent as a header (`apps/web/proxy.ts`, with the list in `src/private-paths.ts`). Every page of a site without `PUBLIC_SITE=yes` says it. `robots.txt` alone does not keep a page out ([Google](https://developers.google.com/search/docs/crawling-indexing/robots/intro.md.txt)).
- **One thing, one address,** and it never changes, also when a name does. Size and grind are choices on the page. Words that we may want one day are kept free of shops (`OUR_PATHS`), and if a person changes an address by hand, the old one leads to the new one for good.
- **Gone is not sold out.** Sold out: the page stays and shows what is close in taste. Archived: it says so and is out of the index. A shop that leaves: the same address, with the public facts. A shop that wants to be removed: 404 from that minute on.
- **`sitemap.xml`** is made when somebody asks for it (`GET /v1/shop/addresses`). Coffees only while they are on sale.
- **Facts for machines:** `Product` with one `Offer` for each size, `LocalBusiness` for a shop. Only what stands on the page, and no stars, because we have none.
- **Titles and descriptions** say what, who and where, never a date, because results stay old for weeks (`apps/web/src/shop/found.ts`).
- **Shared links** have a picture of 1200 × 630 with the bag, the name and the next roast. After each roast the page names another address for it, so nobody shares a date that is over.

`apps/e2e/tests/found.spec.ts` holds every row of the table.

## Markets

A city is a row in `market`: its time zone, its center, the states it ships to, its promises. Opening a second one is data: the row, its neighborhoods and listings, its tax rates. Page 10.16 counts what is missing.

- Times are computed in the roastery's own time zone, never in the server's.
- Slugs are unique inside a market, so addresses carry it: `/chicago/roasters/blue-door`.
- What a visitor sees: the first word of an address says the city, then the cookie `eb_place`, then our first city (`apps/web/src/server/visitor.ts`). A planned city is ours alone.
- **Before the first city opens** everything that sells leads to one page, “Fresh coffee from Chicago roasters, soon.”, beside the policies, “How it works”, help and signing in. Once one of us has said that it opens soon (`market.announced_at`), people can leave an email there. `day-one.spec.ts` walks from an empty database to an open city.

## Security

**Row-level security:** the database itself decides which rows a query may see or change. If our code forgets a filter, it still returns only what the actor is allowed.

- **Three group roles.** `eb_app` acts for a visitor, a customer or somebody of a team. `eb_system` is our own trusted code: checkout, webhooks, the worker, our pages. `eb_numbers` prepares an owner's review: amounts and dates, and no name, address or email. A fourth, `eb_auth`, sees only the tables of the sign-in library.
- **`eb_system` has no right on any table that holds an owner's numbers.** A test compares the list of tables with the list of rights. One of us can look at the numbers of one shop as the actor `support`, only while an owner's permission runs (a day at most), and can change nothing.
- The API logs in as a role that owns nothing and inherits nothing. Every unit of work goes through `withActor` (or `withLook`), which opens a transaction, switches to one of the roles and states who the actor is. A query outside of it fails. The settings end with the transaction, so they cannot leak to the next request.
- Columns that must never leave the server (the contact email of a listing, a card's fingerprint, a payment account, the hash of a code) are not granted to `eb_app` at all.
- People of a shop move an order along and cannot write its amounts. Coffees, prices and roast days are for owners and managers. The ledgers are append-only for everybody.
- Every new table declares its policies in the same migration. A test fails otherwise. What each actor can do stands in `packages/adapters/test`: `rls`, `situations`, `owner-tools`, `numbers`.

Once, by the database owner, after the first migration (`DEPLOY.md`):

```sql
create role eb_api login noinherit password '<generated>';
grant eb_app, eb_system, eb_numbers to eb_api with inherit false, set true;
grant eb_auth to eb_api with inherit true;
```

`DATABASE_URL` uses `eb_api`. `MIGRATION_DATABASE_URL` uses the owner and is given only to the deploy step.

**Limits, stated plainly.** This guards against mistakes in our own code. It does not help if the API's database password is stolen or somebody can run any SQL, because the same login may switch to any of the roles. That a customer does not see our fee is done in the API, because customers and teams share `eb_app`.

### Logs and error reports

The privacy policy says what we keep about a person, so a log holds none of it.

- **One line for each call:** the pattern of the route, the method, the status, how long it took, how often it asked the database, and the word that everything of this tap shares (`packages/adapters/src/trace.ts`). Never an address with its values, an IP address, a cookie, or the values in an error of the database (`logSerializers`). In your own lines write ids. `watch.test.ts` reads the log of a whole day for names.
- Fly.io keeps the log for 7 days. No error report goes to another company.
- **What breaks is a row** (`mistake`, page 10.30, `decisions/0025`). The API, the worker, the website, the browser and both apps tell it, and `shared/mistake.ts` takes out what could belong to somebody.
- Stripe's script is loaded on the payment pages and nowhere else, and no script or cookie follows who came from an ad. The policy says so. Change the policy first, 30 days ahead.
- A new column about a person needs a line in `JOBS_AND_MESSAGES.md`, part 5, and one in the policy, in the same change.

### Headers

- **A page runs only our own scripts.** `apps/web/proxy.ts` makes a word for each answer, and only scripts that carry it run. What a page may load from, frame or send to stands in `apps/web/src/content-policy.ts`. A new service in the browser needs a line there. The browser tests fail without it.
- `Strict-Transport-Security` for two years, a short `Referrer-Policy`, and a `Permissions-Policy` that leaves only the camera and the place to our own pages. No `Cross-Origin-Opener-Policy`: Stripe's forms open a window and need its answer.
- An answer of the API is never kept by a browser or a server in between. The website keeps two things for an hour: the picture of a shared link, and the calendar of a shop.

### Two things that browsers do

- **A page in another language.** A browser that translates a page puts its own texts there, and React goes on writing into ones that nobody sees: a button said $22.00 for a bag of $52.00. `apps/web/src/browser/translated.ts` leads React to the text that is there now (`translated.spec.ts`).
- **A page that is not ready yet.** It is there before its scripts, on a slow phone by seconds. A few lines in the page (`early-script.ts`) remember what was typed and pressed, and `catch-up.tsx` does it once the page can (`early.spec.ts`). A new form needs nothing for it.

## Performance

- Most traffic is public reading. No page is cached. **The API keeps one thing for ten seconds: what the shops of a city sell** (`city-menu.ts`, `decisions/0028`). The page of a coffee, of a shop, the bag and the checkout read their own coffees anew.
- **The API and the database stand in the same region,** because a call asks 10 to 100 times, one after the other.
- The API is stateless. Slow or outside work goes through the outbox and the worker.
- Every list is paged by key. A list asks as often for fifty rows as for five (`watch.test.ts`).
- Each query names its own filter; the policies are the second lock. In policies an actor is looked up as `(select f())` and a membership as `= any (array)`, so it runs once for a query and can use an index.
- Every link between two tables has an index that knows every row (`schema.test.ts`), and so has every question that the product asks often.

**`pnpm size` keeps it so, each night on GitHub.** It fills a database with 100,000 orders in 30 shops, asks every call that reads and needs no address of its own, and runs every timed job once. A page over a second fails, and so does a job over ten. On January 1, 2027, on two small cores: the file with the customers of a shop took 0.9 seconds, everything else less than 0.4, and the payouts of a week 3.2. `ORDERS=1000000 SHOPS=100 pnpm size` asks the same of a larger one.

Calls in a second that one API answers, with the database and the visitors on the same two cores (`pnpm --filter @eightblocks/stage measure 100`):

| Open shops in the city | Before | With the menu kept for ten seconds |
| --- | --- | --- |
| 3 | 103 a second | 224 |
| 50 | 24 | 181 |
| 100 | 12 | 147 |
| 300 | 4 | 73 |

A load test with many people at once has to run on the real servers (`DEPLOY.md`, step 9). Not needed yet: read replicas, partitions for `orders` and `posting`, a spatial index.

## Still to decide

- **Sales tax from $100,000 on.** While the shops file, our own rows in `sales_tax_rate` are enough. Once we file, a box is taxed at the customer's town: then the state's rate file, or a tax service.
- **Map tiles:** the page draws them from `NEXT_PUBLIC_MAP_TILES_URL`. [Stadia Maps](https://stadiamaps.com/pricing/) fits best ($20 a month, no key in the page). Not tried yet.
- **The list of ZIP codes** (`postal_area`) is the one of [GeoNames](https://www.geonames.org/export/zip/), and our terms carry the credit it asks for. Read the license again on the day it is loaded (`pnpm places`).
- **Files of registers:** try real exports of the first three shops before a page promises a name.
- What only the real companies can show, before the first sale: `NEEDS_MIKE.md`.

## Worth knowing before you change something

- **A switch that counts at once** uses `useAtOnce`. `useCall` drops a second press while the first is on its way. A call that must happen once takes the key that `run` hands it, because a key made on the spot is another one for the next press.
- **A set is no roast.** Whatever stops, follows or tells about beans has to take the coffees in it, one by one (`coffeesIn`).
- **A notice or a widget counts people, bags or boxes.** The rows behind it are orders, and somebody can have two.
- **An adapter from memory is a guess.** Open the company's page for each call, and write its address beside the code. What its manual makes possible the rules of its store may forbid (`decisions/0026`).
- **The website asks for a line of its own for each call** (`apps/web/proxy.ts`), because Next does not notice when the other side closes a quiet one.
- **What a browser lays out right a phone may not.** A view that gets `flex` only when a tablet is turned keeps its old height as its width there (`share` in `packages/phone/kit/box.tsx`).
- **The first day of everything** is where the faults were: a new city, a new shop, an empty list (`day-one.spec.ts`).
