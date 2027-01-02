# Eight Blocks: what is done, and what is open

Status: January 1, 2027. The code of the website, of both apps and of everything behind them is written, and every situation of `FLOWS.md` passes in a browser here and on GitHub. Nobody uses it yet. The overhaul is done (`decisions/0047`), and waits for Mike in one pull request.

A page that needs something that is in none of `FLOWS.md`, `OWNERS.md`, `PROBLEMS.md`, `NUMBERS.md`, `WHOLESALE.md` or `JOBS_AND_MESSAGES.md`: stop and ask.

## Written

| Version | What |
| --- | --- |
| 1.0 | Finding, buying, pickup and shipping, problems, unsafe coffee. Claiming and joining, the day of a shop, coffees, roast days, team, payouts. The numbers of an owner. Our own pages |
| 1.1 | Points, taste, regular orders, customers, news, scorecard. For owners: green coffee, batches, how much to roast, what if, the bank, income tax, who comes back |
| 1.2 | Gifts, notes, invites. Shopify orders, Square and the bank by themselves. Wholesale. A second city |
| App for customers | Shop, orders, pickup, shelf and brewing, notices, “I am here”, the lock screen, widgets, Siri, the wallet, passkeys (`MOBILE.md`) |
| App for roasteries | A phone, an iPad or an Android tablet at the counter, beside the roaster and at the packing table |

**Nobody has to see all of it on opening day.** What waits for an approval has no button until then. The first-order discount and the invites can be switched off on our own pages (10.14). Wholesale is off for a shop until its owner turns it on (13.15). “Plan ahead” needs four whole weeks of sales and says so.

## Tried only with fakes

Stripe, EasyPost, Resend, Shopify, Square, Google and Apple were never called from here. Each adapter follows their documents and is tested with their own examples. `NEEDS_MIKE.md` lists what has to be seen once with each. The apps ran in simulated phones and tablets, and nobody has held them in the hand.

## Open, in this order

0. **The overhaul goes in:** Mike looks at the demo, merges the pull request from `overhaul` and protects `main` (`NEEDS_MIKE.md`, part 2). Then that branch goes, and with it the three places that know it: `.github/workflows/ci.yml`, `.github/actions/said/action.yml` and `scripts/said.mjs`.
1. **The servers:** staging at Fly.io and Neon, the migration there, and `eb_api` in its roles. The image, the settings and the release are written and have never run (`DEPLOY.md`). SPF, DKIM and DMARC for the domain. **Done when** a signed-in page is live on staging.
2. **Stripe's test mode:** the checks of `NEEDS_MIKE.md`. **Done when** a statement matches the deposit at the test bank to the cent.
3. **The friend's shop** claims its page and puts its coffees online on staging without help, and answers the three questions about its numbers in five minutes. The next Monday review matches a sheet worked out by hand.
4. **The list of the city:** 123 roasteries, one by one compared with their websites, then published (10.9, 10.10).
5. **The lawyer's text** on the policy pages (11.3, 11.9 to 11.11). Somebody who gets the alarms (`ALARM_URL`).
6. **A load test and a restore** on staging.
7. **The beta** at the first shop. **Done when** 20 real orders finish with nobody fixing anything by hand. The app for roasteries is used there for two weeks before it goes to the stores.
8. **Open:** two more roasteries, QR cards on the counter, emails to the listed ones.
9. **The app for customers** goes out when about 500 people use the site each week.

The first features after that are what a roastery still misses here when it closes its own website (`PRODUCT.md`, “Who it is for”), goods for sale first.

The rules marked **(proposed)** are not confirmed. They stay as they are unless somebody objects.

## The company around it, at the same time

| Item | Blocks | Needed by |
| --- | --- | --- |
| Answer the decisions (guide for owners, tab Decisions). They cover the big rules marked **(proposed)**. The small ones stand below the list there and stay as they are unless somebody objects | The slice that needs each | Nine by Jan 25, most of the others by Mar 29 |
| Domain | Email, sign-in, anything public | Step 1 |
| Friend's shop: license, coffees, photos, roast days, hours, and one real week of sales and costs | Steps 3 and 7 | Jan 25, the numbers by May 1 |
| Accountant: who files the tax, tax on ground and whole-bean coffee, the $3.00, points, and the sales tax sheet (17.5) | The first real sale | Feb 28 |
| Form the company, bank account | Stripe live, D-U-N-S number, app stores | Mar 31 |
| Stripe Connect application | Real payments | May 14 |
| Lawyer: terms, privacy, refunds, roastery agreement, wording for a dangerous batch, and the table “What the law asks” (`FLOWS.md`, part 8) | Step 5 | Order by Apr 30, text by Jun 25 |
| A phone number with a machine, a PO box, the copyright agent ($6), and a license for a business at home if the town wants one | The pages 11.8 and 11.9, every email that sells something | Jun 25 |
| Insurance | The beta | Jun 25 |
| Second and third roastery | Step 8 | Jun 25 |
