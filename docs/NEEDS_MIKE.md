# What only Mike can do

Version of December 27, 2026. Everything that could be built without an account, a signature or a shop is built. This is the rest, in the order that works. Prices were read on the companies' own pages in that week, where a link stands. It is not legal or tax advice.

**Three rules.**

1. No key and no password goes into a chat, an email or this repository. Each goes straight into the place that the table names.
2. Everything in part 1 to 3 works **without a company** and without real money.
3. If something here is unclear, that is a fault of this page. Ask, and it gets better words.

| Part | How long | When |
| --- | --- | --- |
| 1. Look at it on your own computer | 15 minutes | Today |
| 2. The name, a home for the code, the accounts | An hour with a lawyer, then 2 hours | This week |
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

## 2. The name, a home for the code, the accounts

- [ ] **The name, before everything else.** It goes into the web address, the accounts, the company, the agreement and whatever you print, and none of these likes a second one. It is open again. On December 26 we found that somebody owns THEREABOUTS since January 2026, one letter more than ours, for coffee on the internet too. “Eight Blocks”, which you like now, has a neighbor as well: the owner of EIGHT O’CLOCK went against EIGHT50 COFFEE on December 22. *A trademark is the right to be the only one who sells a kind of thing under a name. Whoever holds one can make a newcomer with a similar name take it down again, after the signs are printed.* So take both names to a trademark lawyer for an hour, and then choose. What we found about each stands in `brand-name.md` of the project.

  The software waits for it. `pnpm rename "Eight Blocks" eightblocks.market EB` writes another name into everything within ten seconds. I tried it with this one, and every test passed with it. The logo and two more things are by hand (`DEPLOY.md`, “Another name”). Or tell me the name, and I do it.
- [ ] **GitHub.** This can come before the name, because a repository can get another one later. Make a **private** repository, without a readme. Then, in the folder of the code: `git remote set-url origin git@github.com:YOU/hereabouts.git && git push -u origin main`. The tests start by themselves (“Actions”), there for the first time also in Safari's engine, and once a week in Firefox. If something is red there, send me the text. GitHub gives a private repository [$12 of machine time a month](https://docs.github.com/en/billing/concepts/product-billing/github-actions), about 2,000 minutes. One full run takes about 110, so it is enough for 18 runs. After that it costs $0.006 a minute.
- [ ] **Its address on the internet.** `hereabouts.coffee` is about [$17 for the first year and $43 after that](https://www.namesilo.com/tld/coffee). For Eight Blocks take one without the word coffee, so that nobody thinks of EIGHT O’CLOCK COFFEE: `eightblocks.market` is [$44 a year](https://www.namesilo.com/tld/market), `eightblocks.app` [$17](https://www.namesilo.com/tld/app). Both were free on December 26. Then let Cloudflare look after it (free plan, “Add a domain”, and type their two name servers at the shop where you bought it). Email, files and the site itself need it.
- [ ] **A mailbox** for `help@` and `hello@hereabouts.coffee`: Cloudflare › Email Routing forwards them to your Gmail [for free](https://developers.cloudflare.com/email-service/platform/pricing/).
- [ ] **The accounts.** Use the new email address and an app for the second step of signing in. None needs a company.

| Company | What for | What to make there | Where the values go |
| --- | --- | --- | --- |
| [Fly.io](https://fly.io) | Runs the website, the API and the worker. $11 a month | An organization of its own, in it two apps each for the test site and the real one (`DEPLOY.md`, 3.3). One token: `fly tokens create org` | GitHub secret `FLY_API_TOKEN` |
| [Neon](https://neon.com) | The database. About $20 a month for the real one. The free plan is enough for the test site: it runs about 16 days a month without a break, so stop its worker when nobody tests | Two projects (`DEPLOY.md`, 3.1) | `DATABASE_URL` at Fly.io, the owner's login as GitHub secret |
| Cloudflare R2 | Photos and papers. Free up to 10 GB | Two buckets each, a token for them (`DEPLOY.md`, 3.2) | `R2_…`, `FILES_URL` |
| [Resend](https://resend.com) | Sends and receives email. Free up to 100 a day, [what comes in counted too](https://resend.com/docs/knowledge-base/account-quotas-and-limits), then $20 a month | Two domains there: `hereabouts.coffee` to send, `costs.hereabouts.coffee` to receive (roasters forward their invoices to it). Copy the records it shows into Cloudflare, and add one more, without which Gmail trusts nobody: type TXT, name `_dmarc`, text `v=DMARC1; p=none` | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `MAIL_COSTS_DOMAIN` |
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
| [Square](https://developer.squareup.com) | What a shop's register sold comes in by itself. Its manual asks for no approval | One free app. Back to `https://hereabouts.coffee/connected/square`. `SQUARE_APP_ID`, `SQUARE_APP_SECRET` |
| Bank accounts | A shop's costs find themselves | Part 8 |

## 3. The test site, and trying the real companies

- [ ] `DEPLOY.md`, part 3, from top to bottom, for `staging`
- [ ] Set the GitHub variable `RELEASES` to `on`. From then on everything green goes there by itself
- [ ] The checks in `DEPLOY.md`, part 7

**What no document of these companies answers.** The code follows their manuals, and a fake that behaves like the manual says passes every test. These points have to be seen once with the real test mode. For each: do it, look whether the page says the right thing, and if not, send me what Stripe's page “Events” shows.

| # | Try this in the sandbox | It should |
| --- | --- | --- |
| 1 | Buy with `4242 4242 4242 4242`, with `4000 0025 0000 3155` (the bank asks first), and with `4000 0000 0000 9995` (no money on it). Then `3155` once more: close the bank's window and pay with `4242` in the same checkout | Paid; paid after a second window; a clear no, and the bag is still there. The last one is paid with the second card, and Stripe shows one payment for it, not two |
| 2 | The same with Link, Apple Pay on an iPhone and Google Pay on an Android phone | Paid. The browser's console names no blocked address |
| 3 | “Send it regularly”, every week, and look again in a week: at 8 in the morning of the day before orders close the money is set aside, and taken when they close | An email the day before with the amount, and at Stripe one payment that was held first and then taken. The card was not asked again |
| 4 | Give that regular order another card: `4000 0000 0000 0341`. It can be saved, and every payment with it fails | The email “Your bank said no”, and another card can be given. Then take that card away on Stripe's own page of the customer: the regular order waits for a card, and no alarm rings |
| 5 | A café pays its invoice from a bank account (Stripe's test bank, once “success”, once “fails later”) | “On its way”, days later paid, or the bill opens again. Stripe's fee is 0.8%, $5 at most |
| 6 | Give back half of an order, then all of it | Both arrive, and our books show the same as Stripe the next morning (`/admin/money`: “Books balance”) |
| 7 | Pay with `4000 0000 0000 0259`: the customer goes to the bank against us. Send an answer | The case stands on our problems page with its last day. Stripe takes $15, and $15 more for the answer |
| 8 | A shop connects its bank (Connect's test data), sells something, hands it over, and Wednesday comes | One payout, to the cent like the statement. The sales tax goes by itself, before the 20th of the month after |
| 9 | `BANK_ACCOUNTS=yes` in the sandbox: a shop shows us its test bank | Money that left the account is a cost, money that came in is not. The other way round is the one thing Stripe's manual does not say |
| 10 | In EasyPost's test mode: print one label and cancel it within a minute (later their test does not give money back). Print three at once and press “Ask USPS to collect them” | EasyPost lists one refund, and one pickup for three boxes. The labels print on a 4×6 label printer and on paper |
| 10b | Once the real key is there: send one real box to yourself, and type a size that is too small. Test labels do not travel, and nobody measures them | Its tracking moves the order to “On its way” and “Delivered”. Some days later USPS takes a little more, and our books say “USPS measured a box” |
| 11 | Send a PDF to `blue-door@costs.…` | It waits on the page of costs |
| 12 | With the first real shop: connect its Shopify store (18.13) and its Square register, and let one week come in | The week is the same as in their own reports there, to the dollar. If not, tell me which day differs |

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
| [ ] | **Register the name** at the [trademark office](https://www.uspto.gov/trademarks), once the lawyer has said yes | The name is yours for a marketplace like this one, everywhere in the country. Without it only where people know you | [$350 for each kind of business](https://www.uspto.gov/trademarks/trademark-fee-information), and they do not give it back. The lawyer has a price of their own for writing it |
| [ ] | **Form the LLC** in Illinois, with the final name | The box | About $150 once and $75 a year ([BizReport](https://www.bizreport.com/how-long-to-start-an-llc-in-illinois), check the state's form), one to two weeks |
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

- [ ] **Who files.** A marketplace has to file once its sales in Illinois reach $100,000 in 12 months ([Illinois](https://tax.illinois.gov/research/publications/bulletins/fy-2026-12.html)). Below that each shop puts these sales on its own form ([chart](https://tax.illinois.gov/content/dam/soi/en/web/tax/research/taxinformation/sales/documents/pio-111-il-retailer-flowchart.pdf)), and we hand it the tax before it is due. Is that right, and on which day does it change?
- [ ] **How much.** Groceries carry 1.5% in Cook County and 1% in the other five ([Illinois](https://tax.illinois.gov/research/publications/bulletins/fy-2026-34.html)), and 1% more where a town wants it ([Illinois](https://tax.illinois.gov/research/publications/bulletins/fy-2026-11.html)). Is a bag of beans groceries, whole and ground? And if a shop roasts in one town and hands over in another, which one counts?
- [ ] **Discounts and points.** We pay them, so the tax stays on the full price ([rule](https://ilga.gov/commission/jcar/admincode/086/086001300S21250R.html)). Right?
- [ ] **Postage.** Not taxed, because people could also pick it up ([rule](https://ilga.gov/ftp/JCAR/AdminCode/086/086001300D04150R.html)). Right?
- [ ] **A bag that we buy again.** The mail loses one, and we buy a second one from the shop at its full price and give it away. Who owes tax on it?
- [ ] **Points as a debt.** The books carry points that nobody has used yet as what we owe, 2 cents each. Right?
- [ ] **Wholesale.** A café with a resale certificate pays no tax, an office does. Please read page 17.5 (the sales tax sheet) and the form for the certificate line by line
- [ ] **The numbers for owners** (`NUMBERS.md`, “What we take until somebody says better”): does any of these guesses mislead a shop?
- [ ] **Each shop's own tax account.** We ask for the number and do not check it. Do we have to?
- [ ] **Money that nobody takes**, because a shop never connects a bank or a card is closed. After three years the state wants it ([law](https://ilga.gov/legislation/ilcs/documents/076510260K15-201.htm)). How?
- [ ] **How long** do we keep orders and books? We plan seven years
- [ ] **Chicago's own taxes**: 0.5% of what a “place for eating” sells ([City](https://chicago.gov/city/en/depts/fin/supp_info/revenue/tax_list/restaurant_tax.html)), and 15% on rented software ([EY](https://taxnews.ey.com/news/2026-0384-chicago-fy26-budget-bill-increases-various-taxes-creates-new-social-media-amusement-tax)). Do they touch us or the shops?
- [ ] **Your own taxes** from the first month with income on

**The lawyer** (ask by the end of April, texts by the end of June; $1,500 to $3,000 in our plan)

- [ ] **Terms, privacy, refunds, shipping** (`/terms`, `/privacy`, `/refunds`, `/shipping-and-pickup`). They stand on the site in our words. The numbers in them are what the software really does, and a test compares both. So change words freely, and tell me when a number changes
- [ ] **The agreement with roasteries** (`assets/legal/agreements/2026-12-01.pdf`). Then upload the new one on `/admin/fees`. Without it no shop can open
- [ ] **Regular orders**: Illinois wants the terms before the yes, a message with how to stop, and a way to stop online ([law](https://ilga.gov/legislation/ilcs/documents/081506010K10.htm)). A stricter bill of 2026 [did not pass](https://www.billtrack50.com/billdetail/1964438). Does something like it come back? Our pages 12.6, 12.7 and the email 5.49
- [ ] **Points, gifts and “bring a friend”**: is a point a gift card in the eyes of the law? They run out after 12 months without an order
- [ ] **Unsafe food**: a food facility has to report it within 24 hours ([law](https://codes.findlaw.com/us/title-21-food-and-drugs/21-usc-sect-350f/)). Does that mean a small shop with a counter, or us? And the words we send when a roast is stopped (5.58, 5.73)
- [ ] **Who sells a bag that is shipped**, in the eyes of the [shipping rule](https://www.law.cornell.edu/cfr/text/16/435.2): the roastery, or we? The software does what the rule wants in both cases
- [ ] **What we keep about people, and for how long**: the table in `JOBS_AND_MESSAGES.md`, part 5
- [ ] **What the law asks, and where it is kept**: `FLOWS.md`, part 8. Is that list complete?
- [ ] **When we may stop a shop at once**, and whether we may send a bill to one that has left
- [ ] **Wholesale**: terms of payment, late bills, the certificate for resale
- [ ] **Connected stores, registers and banks** (18.6): we read a shop's other sales in its name, and for Shopify with a key that the shop has made. That makes us its service provider, who may use the orders only to show the shop its own numbers. Does our agreement say so, and is our sentence before the yes enough?
- [ ] **A license for wholesale only**: we do not open such a shop, because a bag to somebody's home is a retail sale ([Illinois](https://dph.illinois.gov/topics-services/food-safety/manufactured-food.html), [Chicago](https://chicago.gov/content/city/en/sites/chicago-business-licensing/home/wholesalefood.html)). Right?

## 7. Fill it

- [ ] **The first of us.** `DEPLOY.md`, part 4, steps 1 and 2
- [ ] **ZIP codes and neighborhoods.** `DEPLOY.md`, part 4, step 5. Read `data/places_chicagoland.csv` once before: I made it from memory, and you live there. “0.8 miles away” and “Logan Square” come from it
- [ ] **The 123 roasteries.** Bring the list in, then compare each with its website and publish it. A minute or two for each, so three evenings. Nobody has checked them yet, and the site says “Checked” with a date. Look twice at the email address: when more than 4% of our emails come back, Resend may stop all of them, the codes to sign in too. The software writes to twenty listings a morning, stops at 2%, and tells you
- [ ] **Sales tax** of each town with a shop, at [MyTax Illinois](https://mytax.illinois.gov/_/), before the shop opens. Two minutes for each on `/admin/cities`. Again on June 1 and December 1
- [ ] **Real photos.** Six pictures on the first pages are computer-made (`apps/web/public/pictures`): `trio`, `cup`, `pour`, `press`, `espresso`, `tray`. Take them at your friend's shop, by a window, in the morning. The same names, and they are in
- [ ] **Your friend's shop**: license, tax number at the state, coffees and photos, roast days, hours, bank. Prepare it for them on `/admin/roasteries`, and let them look through it. One real week of sales and costs, worked out by hand, to put beside our Monday page
- [ ] **Two more shops** that say yes. No code can answer whether roasters want this. Three conversations can
- [ ] **Instagram** with the final name (`@hereabouts.coffee` is what the pages say today), before somebody else takes it

## 8. An approval that takes weeks

| | What | What they want | Then |
| --- | --- | --- | --- |
| [ ] | **Stripe Financial Connections**, to look at a shop's bank account | A registration in the dashboard, in real mode | `BANK_ACCOUNTS=yes`, and the button appears |

Until then a shop types its costs or takes a photo of a receipt, and the page offers “Tell me when”.

**Shopify needs nothing from you any more.** I had planned an app in Shopify's App Store. Then I read their rules word by word: they want no marketplaces there without an approval, and the way our page asked for a store is forbidden. So a shop now makes a key in its own Shopify account, five steps on our page, about five minutes (`decisions/0026`). Do it once together with your friend's shop, if they are on Shopify. You will see where people get stuck.

## 9. The opening

- [ ] The policies count from this day: tell me the date, it is one line in the code (`POLICIES_FROM`)
- [ ] 20 real orders at your friend's shop, with nobody fixing anything by hand
- [ ] Switch each of the switches off and on once (`/admin/switches`), stop one roast for real, and restore the database once (`DEPLOY.md`, part 8)
- [ ] One more person on the staff list who can stop a roast, give money back and answer, for the day you are ill or on a plane
- [ ] `PUBLIC_SITE=yes`, the sitemap at Google and Bing, a QR card on each counter
- [ ] “Open Chicagoland”

## 10. After the opening: your day, your week, your year

The software does most of it and reminds you. This is what is left for a person.

**Each working day.** Open the overview (`/admin`). It shows what waits for a decision: a problem, a claim, a license, a letter, and what broke in our own programs (send me such a line as it stands there). If something could make a person ill, your phone rings at any hour.

**Each week.** On Monday open “How it goes” (`/admin/numbers`): eight weeks of orders and five shares, each with the mark where good begins, and what to do about a warning. Before Wednesday, when the money of the shops leaves, look at `/admin/money`: it has to say “Books balance”. And talk to one roastery that has not joined (`/admin/activity`: the ones that people ask for stand first).

**Each month.** Look that the sales tax we set aside has gone to the shops before the 20th. Send the month to your bookkeeper with “Export for the accountant”. On GitHub two pull requests come by themselves, “Packages” and “Workflows”: small updates of the tools we build with. Green: press “Merge”. Red, or a mail that a package has a hole: send it to me.

| In the year | What | Who does it |
| --- | --- | --- |
| First Monday of January | “Is this still right?” goes to every shop. Who has not answered after 20 days takes no new orders | The software writes. You call who is silent |
| End of January | Each shop gets its Form 1099-K, and the tax office by the end of March ([Tax1099](https://www.tax1099.com/blog/1099-k-deadline-2027/)) | Stripe, once you have switched it on there |
| April 15, June 15, September 15, January 15 | Your own income tax in advance, once the company earns money ([IRS](https://www.irs.gov/faqs/estimated-tax)) | You, with the accountant |
| April 30, November 30, December 31 | Food licenses end: in McHenry, in DuPage, in most other suburbs. In December many new papers come at once | The software writes to the shops 30 days before. You look at each paper |
| Before May 1 | Money that nobody has taken for three years goes to the state ([Illinois](https://www.ilga.gov/ftp/JCAR/AdminCode/074/074007600C04200R.html)). For money of 2027 that is 2031 at the earliest | You, with the accountant |
| June 1 and December 1 | Look up the sales tax of each town that has a shop | You. Two minutes for each town |
| September | The other companies change their calls. Shopify keeps a version for one year, and ours is from October 2026. Ask me to look at all of them, and at the large updates of our tools | You ask, I do it |
| December | Type the days without mail for the next year (`/admin/cities`, “Days without mail”) | You. Five minutes |
| Before the first day of the month in which the LLC was founded | Yearly report of the company, $75. More than 60 days late costs $100 more ([BizReport](https://www.bizreport.com/annual-report-illinois)) | You, online |
| Once a year | Insurance, web address, PO box, and later Apple ($99) | You |
| Every 2 years | The city's license for a business at home, if yours needs one | You |
| Every 3 years | The person for complaints about pictures, $6 | You |

## 11. The app, later

After about 500 people use the site each week.

- [ ] **A D-U-N-S number**: a free number for companies that Apple asks for. Up to a week ([Apple](https://developer.apple.com/support/D-U-N-S/))
- [ ] **Apple**, $99 a year. Join as the company, not as yourself, or your own name shows as the seller ([Apple](https://developer.apple.com/help/account/membership/program-enrollment/))
- [ ] **Google Play**, with an account of the company. A personal one must first run a test with 12 people for 14 days ([Google](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en))
- [ ] **Two forms about privacy**, one for each. The answers stand in our privacy policy
- [ ] Coffee is a real thing, so people pay with Apple Pay or a card, and Apple takes no share of it ([Apple](https://developer.apple.com/app-store/review/guidelines/), 3.1.3(e))

## What nobody can promise you

- **That every situation is covered.** 112 of them are walked through, and each one with pages on the website has a test in a browser. Still each round of looking found something. The last one let a crowd that throws dice press everything at once, week after week. It found, for example, that a shop paid for the second label when it had cancelled the first, and that nobody could have sold their roastery: the new owner could not sign. So real customers will find more. The rule for those: they write to us, a person decides, and the page of an order can refund or replace anything.
- **That the companies behave like their manuals.** That is what part 3 is for.
- **That roasters want it.** No code can answer that. Three conversations can.
