# What only Mike can do

Version of December 26, 2026. Everything that could be built without an account, a signature or a shop is built. This is the rest, in the order that works. Prices were read on the companies' own pages that day, where a link stands. It is not legal or tax advice.

**Three rules.**

1. No key and no password goes into a chat, an email or this repository. Each goes straight into the place that the table names.
2. Everything in part 1 to 3 works **without a company** and without real money.
3. If something here is unclear, that is a fault of this page. Ask, and it gets better words.

| Part | How long | When |
| --- | --- | --- |
| 1. Look at it on your own computer | 15 minutes | Today |
| 2. A home for the code, a name, the accounts | 2 hours | This week |
| 3. The test site, and trying the real companies in their test modes | 1 day | Right after |
| 4. Decide six things | 30 minutes | Before the first shop sees it |
| 5. The company around it | Weeks, mostly waiting | Start in January |
| 6. The lawyer and the accountant | Weeks, mostly waiting | Accountant by February, lawyer by April |
| 7. Fill it | 2 days for the list, then each shop | From March on |
| 8. Approvals that take weeks | Waiting | As soon as the company exists |
| 9. The opening | A day | July 18, 2027 in the plan. The code would allow earlier |

## 1. Look at it on your own computer

You need Node 26, pnpm (`npm i -g pnpm@12.30.1`) and Docker for the database. The code came to you as one file, `hereabouts.bundle`, with every step of its history:

```bash
git clone hereabouts.bundle hereabouts && cd hereabouts
pnpm install && docker compose up -d
pnpm demo
```

It prints two addresses. The second is a desk, and there you can be anybody: Dana who buys, Ana who owns a roastery, one of us. You can move the clock, and read every email that would have gone out. Nothing in it is real: no money, no mail.

- [ ] Buy a bag as Dana. Then be Ana, press “All roasted” and hand it over
- [ ] Press “Two years of numbers for Blue Door” on the desk, be Ana, and open “Review”. Write down every word that you have to read twice. You know no business words, and neither do most owners
- [ ] Press “The very first day”, be Mike, and open the city. This is what you will do for real in part 7

## 2. A home for the code, a name, the accounts

- [ ] **GitHub.** Make a **private** repository, without a readme. Then, in the folder of the code: `git remote set-url origin git@github.com:YOU/hereabouts.git && git push -u origin main`. The tests start by themselves (“Actions”), there for the first time also in Safari's engine, and once a week in Firefox. If something is red there, send me the text. GitHub gives a private repository [$12 of machine time a month](https://docs.github.com/en/billing/concepts/product-billing/github-actions), about 2,000 minutes. One full run takes about 110, so it is enough for 18 runs. After that it costs $0.006 a minute.
- [ ] **The name on the internet.** Buy `hereabouts.coffee`, about [$17 for the first year and $43 after that](https://www.namesilo.com/tld/coffee). Then let Cloudflare look after it (free plan, “Add a domain”, and type their two name servers at the shop where you bought it). Email, files and the site itself need it.
- [ ] **A mailbox** for `help@` and `hello@hereabouts.coffee`: Cloudflare › Email Routing forwards them to your Gmail [for free](https://developers.cloudflare.com/email-service/platform/pricing/).
- [ ] **The accounts.** Use the new email address and an app for the second step of signing in. None needs a company.

| Company | What for | What to make there | Where the values go |
| --- | --- | --- | --- |
| [Fly.io](https://fly.io) | Runs the website, the API and the worker. $11 a month | An organization of its own, in it two apps each for the test site and the real one (`DEPLOY.md`, 3.3). One token: `fly tokens create org` | GitHub secret `FLY_API_TOKEN` |
| [Neon](https://neon.com) | The database. About $20 a month for the real one. The free plan is enough for the test site: it runs about 16 days a month without a break, so stop its worker when nobody tests | Two projects (`DEPLOY.md`, 3.1) | `DATABASE_URL` at Fly.io, the owner's login as GitHub secret |
| Cloudflare R2 | Photos and papers. Free up to 10 GB | Two buckets each, a token for them (`DEPLOY.md`, 3.2) | `R2_…`, `FILES_URL` |
| [Resend](https://resend.com) | Sends and receives email. Free up to 100 a day, then $20 a month | Two domains there: `hereabouts.coffee` to send, `costs.hereabouts.coffee` to receive (roasters forward their invoices to it). Copy the records it shows into Cloudflare, and add one more, without which Gmail trusts nobody: type TXT, name `_dmarc`, text `v=DMARC1; p=none` | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `MAIL_COSTS_DOMAIN` |
| [Stripe](https://stripe.com) | Cards, and the money of the shops | A sandbox with **Connect** switched on. Three webhooks (`DEPLOY.md`, 3.5) | `STRIPE_…` |
| [EasyPost](https://www.easypost.com) | Shipping labels, USPS | The test key, one webhook with a secret | `EASYPOST_…` |
| [Google Cloud](https://console.cloud.google.com) | “Continue with Google” | A project, its consent screen (“In production”, or only people on a list can sign in), an “OAuth client” for a web application. Back to: `https://…/v1/auth/callback/google` for both sites | `GOOGLE_…` |
| [ntfy](https://ntfy.sh) | Rings your phone when something burns. $6 a month | The app on your phone, one topic with a name nobody can guess | `ALARM_URL` (`DEPLOY.md`, 3.6) |
| [UptimeRobot](https://uptimerobot.com) | Looks from outside whether we are there. Free | Two monitors (`DEPLOY.md`, 3.6) | – |
| [Stadia Maps](https://stadiamaps.com/pricing/) | The ground under the pins. $20 a month, because the free plan is not for businesses. Without it the map shows a quiet pattern, so it can wait until the opening | Add the domain there, then no key is needed | GitHub variables `NEXT_PUBLIC_MAP_TILES_URL` = `https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png`, `NEXT_PUBLIC_MAP_CREDIT` = `© Stadia Maps © OpenMapTiles © OpenStreetMap` |

These can wait. Until each is there, its button is not on the site:

| Company | What for | |
| --- | --- | --- |
| [Claude API](https://platform.claude.com) | Reads a photo of a bag or a receipt, so nobody types | `ANTHROPIC_API_KEY`. A few cents a day |
| [Twilio](https://www.twilio.com) | Calls a shop to prove that a page is theirs | `TWILIO_…`. Three other ways to prove it work without |
| [Apple Developer](https://developer.apple.com/programs/) | “Continue with Apple”. $99 a year, and the app needs it later anyway | `APPLE_…`, from the Services ID and the `.p8` file |
| Shopify, Square, bank accounts | A shop's other sales come in by themselves | Part 8 |

## 3. The test site, and trying the real companies

- [ ] `DEPLOY.md`, part 3, from top to bottom, for `staging`
- [ ] Set the GitHub variable `RELEASES` to `on`. From then on everything green goes there by itself
- [ ] The checks in `DEPLOY.md`, part 7

**What no document of these companies answers.** The code follows their manuals, and a fake that behaves like the manual says passes every test. These points have to be seen once with the real test mode. For each: do it, look whether the page says the right thing, and if not, send me what Stripe's page “Events” shows.

| # | Try this in the sandbox | It should |
| --- | --- | --- |
| 1 | Buy with `4242 4242 4242 4242`, with `4000 0025 0000 3155` (the bank asks first), and with `4000 0000 0000 9995` (no money on it) | Paid; paid after a second window; a clear no, and the bag is still there |
| 2 | The same with Link, Apple Pay on an iPhone and Google Pay on an Android phone | Paid. The browser's console names no blocked address |
| 3 | “Send it regularly”, every week, and look again in a week: at 8 in the morning of the day before orders close the money is set aside, and taken when they close | An email the day before with the amount, and at Stripe one payment that was held first and then taken. The card was not asked again |
| 4 | Give that regular order another card: `4000 0000 0000 0341`. It can be saved, and every payment with it fails | The email “Your bank said no”, and another card can be given |
| 5 | A café pays its invoice from a bank account (Stripe's test bank, once “success”, once “fails later”) | “On its way”, days later paid, or the bill opens again. Stripe's fee is 0.8%, $5 at most |
| 6 | Give back half of an order, then all of it | Both arrive, and our books show the same as Stripe the next morning (`/admin/money`: “Books balance”) |
| 7 | Pay with `4000 0000 0000 0259`: the customer goes to the bank against us. Send an answer | The case stands on our problems page with its last day. Stripe takes $15, and $15 more for the answer |
| 8 | A shop connects its bank (Connect's test data), sells something, hands it over, and Wednesday comes | One payout, to the cent like the statement. The sales tax goes by itself, before the 20th of the month after |
| 9 | `BANK_ACCOUNTS=yes` in the sandbox: a shop shows us its test bank | Money that left the account is a cost, money that came in is not. The other way round is the one thing Stripe's manual does not say |
| 10 | Buy a label in EasyPost's test mode and print it. Then send yourself one real letter-size box once the real key is there: test labels do not travel | It prints on a 4×6 label printer and on paper, and its tracking number stands on the order |
| 11 | Send a PDF to `blue-door@costs.…` | It waits on the page of costs |

## 4. Decide six things

Each is built the way the first answer says. Another answer is a small change, most of them on our own pages.

1. **What we take from wholesale.** *Wholesale is a café or an office that buys 5 lb bags every week, instead of a person who buys one.* Built: a café that finds the roaster here costs the roaster 10% in the first 12 months, then 5%. A café that the roaster brings along costs nothing, for good. Why: roasters guard these customers more than any others, and 25% would end the talk.
2. **How many early partners, and for how long.** Built: the first 10 shops pay 20% instead of 25% for 6 months. They will ask.
3. **Who answers customers.** The pages promise an answer within 4 working hours. You have a job. My advice: change it to one working day (`/admin/cities`, “We answer”: 8 hours), and answer mornings and evenings.
4. **What a point is worth.** Built: 1 point for each dollar of coffee, 50 points are $1. That is 2% back. Points are a promise that costs us money later, so begin small. More is easy, less needs a letter 30 days before (`/admin/discounts`).
5. **“I do not like how it tastes.”** Built: one bag back for each customer, once, and we pay it. It is the bravest promise on the site, and the one people tell others about.
6. **When.** The plan opened on July 18, 2027, because building was to take 28 weeks. The code is there now. What is left takes weeks because of people: the lawyer, the accountant, Stripe, the shops. May is possible if part 5 and 6 start in January.

The rest of the rules that nobody has confirmed carry the word **(proposed)** in the documents. They stay as they are unless you object. The guide for owners lists them with the other choice: https://claude.ai/artifact/V5t2636N4CgRczxYbdhHr6 (tab Decisions).

## 5. The company around it

*Why a company at all? If somebody gets sick or a shop sues, they sue whoever sold it. Without a company that is you, with your savings. An LLC is a box: they can take what is in the box.*

| | What | What it is, in plain words | Cost and time |
| --- | --- | --- | --- |
| [ ] | **Trademark search** for “Hereabouts” with coffee, at [uspto.gov](https://www.uspto.gov/trademarks/search) | Whether somebody else owns this name for this kind of business. Do it before anything is printed | Free by yourself. The lawyer can do a deeper one |
| [ ] | **Form the LLC**, Hereabouts LLC, in Illinois | The box | About $150 once and $75 a year ([BizReport](https://www.bizreport.com/how-long-to-start-an-llc-in-illinois), check the state's form), one to two weeks |
| [ ] | **EIN** at [irs.gov](https://www.irs.gov/ein) | The company's own tax number. The bank and Stripe ask for it | Free, ten minutes online |
| [ ] | **A business bank account** | Keeps the company's money apart from yours. If they mix, the box leaks | An hour |
| [ ] | **The town's license for a business at home**, if your town has one | Permission to work from your address | In Chicago [every two years](https://www.chicago.gov/city/en/sites/chicago-business-licensing/home/homebasedbusiness.html) |
| [ ] | **A PO box** in the company's name | Every email that sells something has to show a postal address ([FTC](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)). Without the box it is your home | At a post office. Then `POSTAL_ADDRESS` |
| [ ] | **A phone number with a machine** | Under every coffee there has to be a way to report something by phone ([FTC](https://www.ftc.gov/business-guidance/resources/INFORMAct)). You listen to the machine every day | A few dollars a month. Then `SUPPORT_PHONE`, written like `+13125550190` |
| [ ] | **Insurance**: general liability, and cyber | Pays when somebody gets hurt, and when data is stolen | Ask two brokers. $40 to $100 a month in our plan |
| [ ] | **Somebody for complaints about pictures** at the [Copyright Office](https://www.copyright.gov/dmca-directory/faq.html) | If a shop uploads a photo that is not theirs, its owner has to find you. With it the shop is responsible, and not you | $6, every three years |
| [ ] | **Stripe in real mode**, with Connect | Until then only test cards work. It wants the LLC, the EIN, the bank account, the website and the policy pages | A form of an hour, days of waiting |
| [ ] | **Some money at Stripe** | Refunds and disputes go out of our balance first. Without any, a refund waits | $500 is enough at first |

## 6. The lawyer and the accountant

Take these lists along. The pages are written, and each answers one question of theirs before they ask it.

**The accountant** (by the end of February, an hour or two). *Sales tax is what a customer pays on top and what belongs to the state. Somebody has to add it up and send it in, and the question is who.*

- [ ] **Who files.** Below $100,000 a year in Illinois each shop files its own, and we hand it the tax before it is due. Above, we file for all. Is that right, and on which day does it change?
- [ ] **How much.** 1.5% in Cook County, 1% in the other five, and 1% more where a town wants it. Is a bag of beans groceries, whole and ground?
- [ ] **Discounts and points.** We pay them, so the tax stays on the full price. Right?
- [ ] **Postage.** Not taxed, because people could also pick it up. Right?
- [ ] **A bag that we buy again.** The mail loses one, and we buy a second one from the shop at its full price and give it away. Who owes tax on it?
- [ ] **Points as a debt.** The books carry points that nobody has used yet as what we owe, 2 cents each. Right?
- [ ] **Wholesale.** A café with a resale certificate pays no tax, an office does. Please read page 17.5 (the sales tax sheet) and the form for the certificate line by line
- [ ] **The numbers for owners** (`NUMBERS.md`, “What we take until somebody says better”): does any of these guesses mislead a shop?
- [ ] **Money that nobody takes.** After three years it goes to the state. How?
- [ ] **Chicago's own taxes** on a “place for eating” and on rented software: do they touch us or the shops?
- [ ] **Your own taxes** from the first month with income on

**The lawyer** (ask by the end of April, texts by the end of June; $1,500 to $3,000 in our plan)

- [ ] **Terms, privacy, refunds, shipping** (`/terms`, `/privacy`, `/refunds`, `/shipping-and-pickup`). They stand on the site in our words. The numbers in them are what the software really does, and a test compares both. So change words freely, and tell me when a number changes
- [ ] **The agreement with roasteries** (`assets/legal/agreements/2026-12-01.pdf`). Then upload the new one on `/admin/fees`. Without it no shop can open
- [ ] **Regular orders**: Illinois wants the terms before the yes, a message with how to stop, and a way to stop online ([law](https://ilga.gov/legislation/ilcs/documents/081506010K10.htm)). A stricter bill of 2026 [did not pass](https://www.billtrack50.com/billdetail/1964438). Does something like it come back? Our pages 12.6, 12.7 and the email 5.49
- [ ] **Points, gifts and “bring a friend”**: is a point a gift card in the eyes of the law? They run out after 12 months without an order
- [ ] **Unsafe food**: who reports it, a small shop or we? And the words we send when a roast is stopped (5.58, 5.73)
- [ ] **When we may stop a shop at once**, and whether we may send a bill to one that has left
- [ ] **Wholesale**: terms of payment, late bills, the certificate for resale
- [ ] **Connected stores, registers and banks** (18.6): we read a shop's other sales in its name. Is our sentence before the yes enough?
- [ ] **A license for wholesale only**: we do not open such a shop, because a bag to somebody's home is retail. Right?

## 7. Fill it

- [ ] **The first of us.** `DEPLOY.md`, part 4, steps 1 and 2
- [ ] **ZIP codes and neighborhoods.** `DEPLOY.md`, part 4, step 5. Read `data/places_chicagoland.csv` once before: I made it from memory, and you live there. “0.8 miles away” and “Logan Square” come from it
- [ ] **The 123 roasteries.** Bring the list in, then compare each with its website and publish it. A minute or two for each, so three evenings. Nobody has checked them yet, and the site says “Checked” with a date
- [ ] **Sales tax** of each town with a shop, at [MyTax Illinois](https://mytax.illinois.gov/_/), before the shop opens. Two minutes for each on `/admin/cities`. Again on June 1 and December 1
- [ ] **Real photos.** Six pictures on the first pages are computer-made (`apps/web/public/pictures`): `trio`, `cup`, `pour`, `press`, `espresso`, `tray`. Take them at your friend's shop, by a window, in the morning. The same names, and they are in
- [ ] **Your friend's shop**: license, tax number at the state, coffees and photos, roast days, hours, bank. Prepare it for them on `/admin/roasteries`, and let them look through it. One real week of sales and costs, worked out by hand, to put beside our Monday page
- [ ] **Two more shops** that say yes. No code can answer whether roasters want this. Three conversations can
- [ ] **Instagram** `@hereabouts.coffee`, before somebody else takes it

## 8. Approvals that take weeks

| | What | What they want | Then |
| --- | --- | --- | --- |
| [ ] | **Stripe Financial Connections**, to look at a shop's bank account | A registration in the dashboard, in real mode | `BANK_ACCOUNTS=yes`, and the button appears |
| [ ] | **Shopify**: a public app that many stores can use ([how](https://shopify.dev/docs/apps/launch/distribution)) | A partner account, a one-time fee, a review of the app, “protected customer data”. Back to `https://hereabouts.coffee/connected/shopify`, three privacy webhooks to `/v1/shop/webhooks/shopify` | `SHOPIFY_…` |
| [ ] | **Square**: an app for the register | A developer account. Back to `https://hereabouts.coffee/connected/square` | `SQUARE_…`, `SQUARE_SANDBOX=no` |

Until then a shop uploads a file or types one number a week, and nothing on the site speaks of it.

## 9. The opening

- [ ] The policies count from this day: tell me the date, it is one line in the code (`POLICIES_FROM`)
- [ ] 20 real orders at your friend's shop, with nobody fixing anything by hand
- [ ] Switch each of the switches off and on once (`/admin/switches`), stop one roast for real, and restore the database once (`DEPLOY.md`, part 8)
- [ ] One more person on the staff list who can stop a roast, give money back and answer, for the day you are ill or on a plane
- [ ] `PUBLIC_SITE=yes`, the sitemap at Google and Bing, a QR card on each counter
- [ ] “Open Chicagoland”

**After that** the software reminds you: each working day of what waits for a decision, on Monday of the numbers, on June 1 and December 1 of the tax rates, and in January every shop gets the question that the law wants. The calendar for the year is in the launch checklist.
