# Hereabouts: build plan

Status: 2026-12-24. One developer, 15 to 20 hours a week, with AI coding tools. Weeks count from Monday, January 4, 2027. Dates are estimates, not commitments.

This version adds the owner's side in full: claiming a page, managing coffees, problems, and the numbers. That is about 60 more pages and emails before opening than the first plan of December 23 had, and about **six more weeks**: the opening moves from June 6 to **July 18, 2027**.

**A choice for the product owner.** If an opening in June matters more than having the numbers on day one, build M6 after the opening. Then the doors open around June 27 and the numbers follow by July 18. The plan below assumes the numbers are part of the opening, because they are the reason for a roastery to join before we can prove that we bring customers.

The directory and ordering launch together. Money is the riskiest part and comes first. The directory only reads data and comes late. The app comes after launch.

A slice is done when its check passes in CI on the staging deploy, and when every situation, page, email and route it adds has a browser test (`PRINCIPLES.md`, part 4). The dates below were estimated with 18 browser journeys, not with all situations. They are looked at again after M1. Every slice names its pages (numbers of the designs), its tables, and its rules in `FLOWS.md`, `OWNERS.md`, `PROBLEMS.md`, `NUMBERS.md`, `JOBS_AND_MESSAGES.md` or `WORDS.md`. If a page needs something that is in none of these, stop and ask.

## Before week 1: what already exists

- [x] Monorepo, lint, type-check, composition root, one use case end to end
- [x] Migrations 0001 to 0008: tables for every page of version 1.0, for the owner's side and the numbers, and for the app, points, regular orders and gifts, with row-level security
- [x] Tested rules in `packages/core`: order steps, what happens when a shop forgets one, tax on an order, what a refund is made of, who gets a page, when a shop may open and stay open, what a coffee needs, what happens with each of 23 problems, and every formula of the numbers
- [x] 515 automatic tests
- [x] `FLOWS.md`, `OWNERS.md`, `PROBLEMS.md`, `NUMBERS.md` (the rules), `JOBS_AND_MESSAGES.md` (45 timed jobs, 80 emails), `WORDS.md` (what a page says in the cases that are not drawn) and `API.md` (every call and the pages that need it)
- [ ] The rules marked **(proposed)**, confirmed by the product owner

## M0 · Foundation (week 1, by Jan 10)

- [ ] Private GitHub repository, first green CI run, preview deploys for web, staging for api and worker
- [ ] The checks, before the first page: `PRINCIPLES.md`, part 10. Newest pnpm, TypeScript and Awilix, a complete container, walls between modules, limits for coverage and planted faults, Playwright with three browsers and a start file with fakes
- [ ] Migrations applied on staging, with `hb_api` in the three group roles
- [ ] Better Auth: email code, Google, Apple. Pages 4.1, 4.2, 4.8, 4.10, 4.11, 5.1, 5.25, 5.28, 10.18
- [ ] The first 12 components in `packages/ui` (2 exist), each with its states: loading, at work, not right, saved, not saved (`DESIGN.md`, website 0.6)
- [ ] Outbox worker sends one email. SPF, DKIM and DMARC set for the domain
- **Done when:** a signed-in page is live on staging and CI is green.

## M1 · Walking skeleton (weeks 2 to 3, by Jan 24)

- [ ] One seeded roastery and coffee. Pages 1.13, 2.1, 2.3, 2.7, 5.2, 7.1
- [ ] Guest checkout with the payment fake, then Stripe test mode, `idempotency_key` from the first day
- [ ] The Stripe webhook is the only place that marks a checkout paid, and turns its `draft` orders into `placed`. Pages 2.4, 2.11, 2.12
- [ ] Ledger entries for the sale
- **Done when:** “guest buys one bag for pickup, the roastery sees it” passes end to end, also when the browser closes right after paying. A checkout nobody paid never shows up in the shop.

## M2 · Claiming, joining, coffees (weeks 4 to 8, by Feb 28)

- [ ] Claim with a code, the page is theirs at once, a page without orders, the first week. Pages 6.1 to 6.4, 6.10 to 6.14, 6.18, 6.19, 5.19, 5.55, 5.72, 10.9, 10.10
- [ ] We type a shop in for its owner. Pages 10.23, 6.20, 5.56
- [ ] License, agreement with the shop's own fees (`planToOffer`), seven steps, our look, open on the chosen day (`missingToOpen`, `opening_check`). A nightly look at license, agreement and bank (`mayTakeOrders`). Pages 6.5 to 6.9, 6.21, 7.2, 7.23, 8.8, 10.8, 5.20, 5.26, 5.33, 5.39, 5.43, 5.77
- [ ] Coffees, sizes, photos, ready bags, sold out, archive, import. Pages 8.1 to 8.5, 8.11 to 8.14, 8.17, 1.22, 11.5
- [ ] Roast days, days off, moving a roast, pause, bag limit, pickup hours, shipping. Pages 8.6, 8.7, 8.10, 8.18, 8.19, 7.16, 1.24
- [ ] Stripe Connect set-up inside our page. Page 6.8
- [ ] Owner, manager, staff and accountant, invites, one email with several shops. Pages 9.4, 9.5, 9.7, 9.8, 6.15, 5.21, 5.74
- **Done when:** the friend's shop claims its page and publishes its coffees on staging without help, and a staff login cannot change a price.

## M3 · Several roasteries, prices, discounts (weeks 9 to 12, by Mar 28)

- [ ] The bag by roastery, two dates, things that changed. Pages 2.1, 2.2, 2.8, 2.9, 1.14, 1.23
- [ ] Address check, shipping price, tax (`orderTax`). Pages 2.10, 4.9, 11.7
- [ ] Fee plans, who brought whom, QR links. Pages 1.12, 8.9, 10.13
- [ ] $3.00 off with the second check before paying, once also from two open windows. The job that closes payments nobody finished. Pages 2.5, 2.6
- [ ] One payment, several orders, ledger lines per order
- [ ] Guest orders: find by email, join an account. Account, new email with a way back, addresses, delete. Pages 3.17, 3.27, 3.28, 5.30, 4.3, 4.4, 4.7, 5.44
- **Done when:** two-roastery orders, one-time discount and 0% QR customers all pass, and the ledger test is green.

## M4 · From paid to in their hands, and when it goes wrong (weeks 13 to 17, by May 2)

- [ ] Today, roast plan, “All roasted” with undo, pack list, stickers. Pages 7.1 to 7.6, 7.17, 7.21, 8.25
- [ ] Orders, hand over by name with undo, code as an option. Pages 7.7, 7.8, 7.10, 7.11, 7.18, 3.6
- [ ] A test order, from both sides. Page 7.22
- [ ] Labels and tracking, and asking USPS to collect. Pages 7.12, 7.19, 3.3, 3.4
- [ ] Order pages, cancel, ship it instead (a second small payment), “would you buy it again”. Pages 3.1, 3.2, 3.5, 3.7 to 3.10, 3.14, 3.22, 3.38 to 3.42, 5.78
- [ ] When the shop forgets to press (`overdue`). Pages 3.43, 5.79, and the late orders on 10.1
- [ ] Moved, cannot make, only some coffees. When the day moves a second time, no answer means the money back (`whenSilent`). Pages 7.9, 3.15, 3.19
- [ ] Reports: all 23 kinds through `decideProblem`, and refunds (`refundFor`). Pages 3.11 to 3.13, 3.24 to 3.26, 3.29 to 3.33, 3.37, 7.13, 10.4 to 10.6
- [ ] The question to the shop, with its 24 hours. Pages 14.1, 14.2, 3.35, 5.57, 5.66
- [ ] Stopping a batch, and the phone that rings. Pages 14.3, 14.4, 3.34, 3.36, 10.25, 5.58, 5.73
- [ ] Clock jobs: close a roast, last day, end of hold, end of a question, end of a choice (`JOBS_AND_MESSAGES.md`, part 2). An email for each step (group 5)
- **Done when:** pickup, shipping, part refund, no-show, a moved roast and a stopped batch pass, and every clock job can run twice without harm.

## M5 · Payouts and admin (weeks 18 to 19, by May 16)

- [ ] Release on hand-over, first scan or day 7, weekly payout, statement. The sales tax we set aside as a payout of its own, before the 20th. Pages 9.1, 9.2, 10.15
- [ ] Settings with try-out. A higher fee or a new agreement writes to the shops 30 days before (`firstDayOf`). Pages 10.13, 10.14, 5.27
- [ ] Overview, orders, roasteries, our staff list, change log. Pages 10.1 to 10.3, 10.7, 10.17, 10.19
- **Done when:** a statement matches the test bank deposit to the cent.

## M6 · The numbers (weeks 20 to 22, by Jun 6)

The formulas exist and are tested. This is screens, uploads and one nightly job.

- [ ] Set-up in three questions, typed week, file with columns, missing numbers. Pages 18.1 to 18.8, 18.10 to 18.12
- [ ] What a bag leaves, by place. Pages 15.5, 15.6, 8.14
- [ ] The Monday review, its three things, the month, sales, what Hereabouts brings. Pages 15.1 to 15.4, 15.9, 15.12, 9.3, 5.59, 5.62, 5.70, 5.71
- [ ] Costs with photos and forwarded invoices, regular costs. Pages 17.1 to 17.4
- [ ] Sales tax sheet, folder for the accountant, their invitation. Pages 17.5, 17.6, 17.8, 5.61, 5.65, 5.76
- [ ] Letting us look for a day, alerts. Pages 18.6, 18.9
- [ ] Charts as components in `packages/ui`: columns, stacked, lines, bars, falls, one bar in parts, grid, dots. Each with a table and a tip
- **Done when:** the friend's shop answers the three questions in five minutes, the next Monday's review matches a sheet worked out by hand, and an admin login gets “permission denied” on `expense`.

## M7 · Directory (weeks 23 to 25, by Jun 27)

- [ ] 123 listings, neighborhoods, map, search. Pages 1.1 to 1.11, 1.15 to 1.21, 1.25, 1.27
- [ ] Being found: titles, `noindex`, real addresses, `sitemap.xml`, facts for machines, pictures for shared links (`ARCHITECTURE.md`)
- [ ] “Tell me when”, listing events, monthly report. Pages 1.16, 1.26, 5.14, 5.24, 10.9, 10.11
- [ ] Following and email settings. “Stop these emails” without signing in, before the first email that sells something goes out (`email_off`). Pages 4.5, 4.6, 4.12, 5.10
- **Done when:** “a roastery joins and the email goes out” passes, and each listing shows its checked date.

## M8 · Hardening and private beta (weeks 26 to 27, by Jul 11)

- [ ] Policy pages with the lawyer's text. Pages 11.3, 11.9 to 11.11, and the help pages 11.1, 11.2, 11.4
- [ ] Accessibility on every journey, security list, limits against misuse and deleting old data (`JOBS_AND_MESSAGES.md`, parts 5 and 6), load test, restore test, status page (11.6)
- [ ] Private beta at the first shop
- **Done when:** 20 real orders finish with nobody fixing anything by hand.

## M9 · Open (week 28, by Jul 18)

- [ ] Two more roasteries, QR cards on the counter, emails to listed roasteries
- [ ] Alerts for failed payments, stuck orders and unsent messages, and somebody who gets them

## If time runs short: draw later, do by hand first

These situations are rare in the first months. Each has a design and a table. Until its page exists, people write to us and the operator does the step in the order page or the database. This saves about four to five weeks (estimate) and removes no promise.

| Pages | Until then |
| --- | --- |
| 3.18 Change an order | Cancel and order again, or write to us |
| 3.20, 7.20 The box came back; 3.21 The shop was closed; 3.23 Delivered but not here | Write to us, we answer with a refund or a new box |
| 3.16, 7.15 A person looks again | Reply to the email |
| 6.13, 6.14, 6.22 Add a roastery, already claimed, who asks; 6.23 something is wrong; 6.24 home roasters | An email address on the page |
| 6.16, 6.17 A call, or another way to prove it | We phone the shop ourselves, or look at the paper |
| 7.14 Message a customer; 9.6 Stop selling | Call or write to us |
| 8.15 Recipe steps; 8.16 several at once; 8.20 changes in their store; 8.21 sets; 8.22 mugs | One text field for the recipe. The rest waits |
| 8.23, 8.24 Files from other systems | They send us the file, we bring it in |
| 10.12 Sales email; 10.16 Cities; 10.20 to 10.22 Customer, questions, switches | A shared mailbox and the database |
| 10.24, 14.5, 14.6 The pattern of problems; 10.26 ready answers; 10.27 lost boxes | A query on Monday, a text file, and the form at usps.com |
| 11.8, 11.12 Report a concern | An email address and a phone number on the page. The law wants both, so the number stays |

**Never by hand:** paying, cancelling, refunding, handing over, stopping a batch, the clock steps, and the messages for them.

## After launch

| Version | What | Pages |
| --- | --- | --- |
| 1.1 | Points, taste, regular orders, running-out reminder, customer list, news, scorecard. For owners: green coffee, batches, how much to roast, what if, cash plan, income tax, who comes back | 12.1 to 12.7, 13.1 to 13.3, 5.49 to 5.52, 16.1 to 16.12, 17.7, 15.7, 15.8, 15.10, 15.11, 5.60, 5.63, 5.64, 5.68 |
| App 1.0 | When about 500 people use the site each week. 258 screens for each phone. Order: sign-in and shop, orders and pickup, shelf and brewing, notices, then live order and widgets | App design |
| 1.2 | Notes, gifts, invites. For owners: Shopify orders, Square and the bank by themselves, seasons | 12.8 to 12.10, 12.12, 5.53, 16.13 |
| By January 3, 2028 | The yearly question to each shop: is this still right? The law asks it of marketplaces. About half a day of work | 5.80, 9.9 |
| Then | Wholesale, second city | 13.4 to 13.14, 12.11 |

A forecast needs four complete weeks and gets useful after eight, so “Plan ahead” in 1.1 loses nothing: on opening day no shop has the weeks yet.

## Business track, at the same time

| Item | Blocks | Needed by |
| --- | --- | --- |
| Answer the decisions (guide for owners, tab Decisions). They cover the big rules marked **(proposed)**. The small ones stand below the list there and stay as they are unless somebody objects | The slice that needs each | Nine by Jan 25, most of the others by Mar 29 |
| Domain, trademark search | Email, sign-in, anything public | M0 |
| Friend's shop: license, coffees, photos, roast days, hours, and one real week of sales and costs | M2, M6 and the beta | Jan 25, the numbers by May 1 |
| Accountant: who files the tax, tax on ground and whole-bean coffee, the $3.00, points, and the sales tax sheet (17.5) | Tax in M3, M6 | Feb 28 |
| Form the company, bank account | Stripe live, D-U-N-S number, app stores | Mar 31 |
| Stripe Connect application | Real payments | May 14 |
| Lawyer: terms, privacy, refunds, roastery agreement, wording for a dangerous batch, and the table “What the law asks” (`FLOWS.md`, part 8) | M8 | Order by Apr 30, text by Jun 25 |
| A phone number with a machine, a PO box, the copyright agent ($6), and a license for a business at home if the town wants one | The pages 11.8 and 11.9, every email that sells something | Jun 25 |
| Insurance | The beta | Jun 25 |
| Second and third roastery | M9 | Jun 25 |
