# Numbers: what the roastery runs its business with

Written 2026-12-23. Every formula lives in `packages/core/src/business` and is tested. The designs run the same code (bundled), so a number on a page is a number the product would show. Tables: `db/migrations`. Page numbers are those of “Eight Blocks for roasteries”.

**Why it exists.** An online store tells an owner what was sold on that store. This tells them what the whole business kept, from the counter, their own website, wholesale and Eight Blocks together, what to do about it this week, and what comes next. It also works for a roastery that sells nothing here **(proposed)**.

## 1. The words

The screen never uses the accountant's word alone. The same thing, both ways:

| On the screen | Accountant | How it is worked out |
| --- | --- | --- |
| Sales | Net sales | Counter + website + wholesale + Eight Blocks, without sales tax, tips and shipping, less refunds |
| Beans | Cost of green used | Green pounds that went into what was sold × what those pounds cost, delivered |
| Left per bag | Contribution margin | Price − beans − bag and label − card fee − commission − postage the shop paid |
| The shop | Fixed costs, overhead | Regular costs of a year ÷ 365 × the days, plus the days' part of things that last for years |
| One-offs | Non-recurring costs | A repair, a market stand. In the week they are paid |
| Kept | Net profit before owner's draw and income tax | Everything left per bag, added up, − coffee nobody paid for + what drinks and food left − the shop − one-offs |
| Bags that pay for the shop | Break-even point | The shop ÷ what an average bag leaves, rounded up |
| In the bank | Cash | Typed by the owner, never guessed |

### What counts as a sale, and on which day

| Place | Counts | On the day |
| --- | --- | --- |
| Eight Blocks | The list price. Our $3.00 and points are our cost, not theirs | The coffee is handed over or given to the mail (`app_order_amounts(…, by_day => 'handed_over')`). The sales tax sheet counts the day it was paid |
| A new bag for one that went wrong | Its beans, bag and label count, like for any bag. If we pay for it, it is a sale at the full price. If it was the shop's mistake, it is no sale, and our commission on the first bag comes back. The columns say `new_bag`, so it is not counted as an order or as demand | It is handed over or given to the mail. Never on the state's form |
| Counter | What the register calls net sales: no tax, no tips | It is rung up |
| Their website | Coffee, without shipping and tax | It is ordered |
| Wholesale | What went out, paid or not | It goes out |
| Everywhere | Refunds come off, on the day they are made. For orders here only when the shop gave the money back, not when we did (`app_order_refunds`). Our commission and the card fee of that bag come off the fees on the same day, so a $22.00 refund costs the shop the $16.95 it had got. A gift card counts when it is used, not when it is sold | |

### What a payment does

Money that leaves the bank is not always a cost of that week. Each kind of cost has one treatment (`TREATMENT` in `costs.ts`, the same list as `expense.category`, compared by a test):

| What | When it counts | Example |
| --- | --- | --- |
| Comes back by itself | A little every day, over the year | Rent, wages, insurance, interest |
| Happens once | In the week it is paid | A repair, a market stand |
| Lasts for years, from $500 on | Bit by bit over the years it lasts (`expense.lasts_years`). The screen asks “How many years?” | A roaster, a grinder |
| Goes with each bag | When the bag is sold, so the invoice does not count again | Green, bags and labels, postage |
| Never | It was not theirs, or it is their own share. It is in the cash plan | Sales tax, income tax, own pay, paying back a loan |

## 2. The formulas

- **Beans for a bag** (`leftPerBag`, `greenLbFor`). Roasting takes water out: `green = roasted ÷ (1 − loss)`. A 12 oz bag of a coffee that loses 18% takes 0.91 lb of green.
- **Loss** (`usualLoss`). The median of the owner's own batches, from six on. Until then the usual one for the roast: light 12%, medium 15%, dark 20% ([Royal Coffee](https://royalcoffee.com/understanding-roast-yield-and-loss/)). A batch outside three times the usual spread, and at least 1.2 points off, is “unusual” (16.9).
- **Batches** (`batchesFor`). As few as possible, all the same size, never over the largest batch of the roaster (8.25). If a coffee needs less than its smallest batch, the plan says the smallest batch, and what is left over goes on sale as ready bags (8.3). If a day needs more batches than it has room for, the plan says so when orders close, and names the coffee that can wait for the next day.
- **Green price.** The delivered price of the lot, by first in, first out. Paying for green is money leaving the bank. It becomes a cost on the day it is roasted and sold.
- **The shop and one-offs** (`costsOf`). See the table above. A payment with a day in the future is a planned one: it stands in the cash plan now (“Add a payment”, 16.11) and counts in its own week. A regular cost has a first and a last day, so a new rent does not change last year. A bill that differs each month counts with the average of its last twelve (`usualBill`).
- **Coffee nobody paid for** (`coffee_not_sold`, 18.8). Tastings, gifts, a burnt batch, bags that got too old. The beans cost money too, so they have their own line.
- **Drinks and food** (`numbers_setting.drinks_cost_bps`, 18.12). One number a week, less what milk, cups and pastries take of each dollar. Without this line a café's rent would sit on its bags alone.
- **What a sale costs at their own places** (`place_rate`, 18.6). Asked once: card fee at the register and on the website, the box, the postage when they ship for free. We start with the usual rates: [Square](https://squareup.com/us/en/payments/our-fees) 2.6% + 15¢ in person, [Shopify](https://www.shopify.com/pricing) 2.9% + 30¢ online (both read on 2026-12-23).
- **One typed number** (`openBook`). A total says how many dollars came in, not which coffee went out. Beans and bags then follow what was usual at that place in the last eight weeks, or else what the places we know sell, and every page says “about”. Days, hours and single coffees are never estimated: those charts need the file and are left out without it.
- **What a price change does** (`priceChange`). Not “will they stay?”, which nobody knows, but “how many can leave before it was a mistake?”.
- **How much to roast** (`forecast`). Average of the last 8 weeks, recent weeks weigh more, × the season from last year (counted half, because one year can be luck) + what the owner adds by hand. Weeks with days off, and weeks that are not complete, are left out. It tests itself on the last 8 weeks and says how far it was off, and shows a range that holds in 8 of 10 weeks. No forecast under 4 complete weeks.
- **When to order green** (`greenPlan`). Use a week from the forecast → the day it runs out → minus the importer's days → minus 7 spare days. States: fine, soon, now, late.
- **Will the money be enough** (`cashPlan`). The balance of each day, not of each month, because rent and a green order on one weekend can hurt in a good month. What is due today counts today. Sure and expected amounts are marked.
- **Who comes back** (15.7). Of the people who bought for the first time, how many had bought again after 4, 8, 12, 16 and 26 weeks. Somebody who came six weeks ago counts only in the point for four weeks, so new customers never pull the line down. A person is known by the card or link, the email of the shop's own store, or the account here. The same email is one person.
- **Gone quiet** (15.7). At least five purchases, and twice the usual time has passed. The usual time is the median of the days between purchases.
- **What keeps people** (15.7). How many came back within eight weeks among those who did one thing first, such as buying two coffees. Shown only from 30 people on, and as “so try this”, never as a cause.
- **Busy hours** (15.3). Bags in each open hour, average of 8 weeks, only from a register's file with times. “Two people” stands under it when five bags or more go in two hours in a row.
- **Seasons** (16.13, version 1.2, needs a year). December against the average month, and dates worked back from it: boxes six weeks before December plus the weeks the printer took last time; green for eight weeks, twelve days ahead or whatever the importer needs; the gift set on November 1; one more roast day in the first week that needs more than ten batches a day; the last roast that `arrival` still brings before December 24; and a week off where last year left less than half of a usual week.
- **What Eight Blocks brings** (9.3). What was sold here, what we took, and what it left. New people × what an average customer of this shop spent in twelve months (15.7) is what they may bring in a year, shown from five new people on and always with “if they buy as often as your other customers”.
- **Put aside** (`putAside`). A part of what was kept, set by the owner or the accountant. Never less than zero.
- **Sales tax.** See section 6.

### What we take until somebody says better

Every one of these is said on the page as a guess, and gone as soon as there is a real number. **(proposed)** as a whole: an accountant should read the list once.

| What | We take | Until |
| --- | --- | --- |
| A bag with its label | 70¢ up to 600 g, $1.00 up to 1.5 kg, $1.20 above | They type their own (18.2) |
| Bags in one payment | 1.3 | A file says it |
| A pound for a café | Half of what the counter takes | They type their price for a pound (18.6) |
| A bag for a café | 5 lb | – |
| Weight lost in the roaster | 12%, 15% or 20%, by the roast | They type it, or weigh six batches. A typed number stays, also when the scale says something else: the page shows both |
| How exact “kept” is (`howExact`) | Beans can be off by 2 points of loss, what a typed place sold by 10%, the shop by 5% as long as no bill is in. Rounded up to steps of 5%, never under 5% | The guess is gone |
| When cafés pay | 14 days after the bags. Orders of cafés that order here have bills, so their days are known | – |
| When their own sales are in the bank | What the weekend took on Monday, the rest on Thursday. Our payout on Friday | They connect the bank |
| When a regular cost is due that was typed at the start (18.3) | By the month on the first of the next one, by the week on the next Friday, by the year twelve months from now on the first (`firstDue`) | They say the day on 17.4 |
| How much one order of green covers | 6 weeks and the 7 spare days. Lots of one importer whose last days lie within 3 days go out in one order | They type another amount |

A place without a number is missing until somebody says it. After four weeks without a sale we stop to ask for it.

Shown dollars always add up: `dollarsThatAddUp` rounds a list so that its parts give the total on the page. A part that also stands alone somewhere else, like the $1,100 a week for the shop, keeps its own rounding (`asIs`).

**We never fill a gap.** A place without a number makes the week “at least $480” (18.11), and that week is left out of averages until it is complete.

**Little says little.** Under 5 answers no taste result is shown. Under 12 weeks no “how far off”. A small number is called small on the page.

## 3. Where the numbers come from

| Source | At launch | Later |
| --- | --- | --- |
| Eight Blocks | Our own orders, live | |
| Their website | A file (Shopify, Squarespace, Wix, WooCommerce) or one typed number | 1.2, built: Shopify orders by themselves, with a key that the shop makes in its own store (`decisions/0026`) |
| Counter | The register's file, or one typed number a week | 1.2, built: Square |
| Wholesale | One typed number a week | 1.2, built: what cafés order here counts by itself (`WHOLESALE.md`), and only the rest is typed |
| Drinks and food | One typed number a week, only for shops that sell them | |
| Costs | Typed, a photo of a receipt, a forwarded invoice | 1.2, built: the bank, read only |
| Green coffee | Typed prices | 1.1: purchases, counts, batches |

Typed numbers go to `sales_total`. A day can be counted only once (`sales_total_no_overlap`), so typing a week again replaces it. Files go to `imported_order`, where the same order number cannot come in twice. A line that is not coffee (a mug) is kept only for the tax. A file is read in the name of the person who uploaded it.

If a number is twice or half of the usual, the page asks once before it saves (18.8).

### What a file means

- A file covers whole weeks, from the Monday of its first order on. A day that a file covers cannot be typed anymore. A typed number that reaches over the end of a month is divided by days.
- Lines wait in `business_file` until the owner has said what each strange name is. Then they come in, and the lines are gone. A file that nobody finishes is deleted after 30 days.
- Names are matched by their words, so “Guji Hambela, 12 oz” finds “Ethiopia Guji Hambela”. A name that says nothing is asked once and remembered (`import_memory`).
- Cancelled and unpaid orders are skipped, gift cards are left out: they are money for later. A refund takes money off and no bag, because the beans are gone.
- An order without a time stands at midnight, and the page about busy hours leaves it out.

### By themselves (1.2, `business/connected.ts`)

An owner or manager connects Shopify, Square or a bank on 18.6. For Shopify the shop makes a key in its own store, five steps on 18.13. At Square they say yes on Square's page, and at their bank they sign in, in a window of Stripe. We only read, and nothing of ours can change anything there.

- **The key for Shopify** is the ID and the secret of an app that belongs to the shop. We try it before we keep it, and the page says what is missing: another account, not installed, a wrong key, no `read_orders`, or the one more yes that Shopify wants for customer data (`KeyProblem`).

- **Which day it begins.** On the day after the last one that a file covers. Without a file it begins with the first whole week of the last 60 days, because Shopify shows no more to a new app. Older weeks come in as a file.
- **The first look.** The first orders of a source wait as a whole in the page of a file (18.7), where the owner sees what we take each name for. After that yes everything comes in by itself. Whoever has brought a file from there before has looked already.
- **A new name.** An order with a name that nobody has explained waits as a whole, and the source speaks only until the day before it. So a week is never complete with a hole in it. It says “1 order waits for one word” on 18.6 and 18.8.
- **One place, one source.** Two of them for the counter would count each sale twice, so the second one is refused.
- **An order that changed** is counted anew: a refund, a bag taken off, a cancelled order. An order that a file has brought stays as the owner has seen it. Shopify orders have the number that stands in the file, so none counts twice.
- **What an order is worth.** Without tax and postage, with discounts taken off. Shopify: the price of a bag after discounts, and what is left of the order after refunds. A tip and postage that went back are neither coffee nor a refund of it. Square: the total of a line less its tax. What came back at the register is an order of its own with a minus.
- **Which day.** Shopify: when it was ordered. Square: when it was paid. An order that is paid and not packed yet counts at once, because Square closes it only after that, and some shops never say so.
- **An invoice from Square** is left out **(proposed)**. It goes to a café, and the owner has that under wholesale.
- **Who bought** comes along only when the owner has ticked it. A customer who asks what the shop knows about them, or wants to be forgotten, asks the shop: 15.7 shows it and forgets it (`ownCustomers`). Name and address go at once, and the sums stay.
- **The bank.** Only what is booked counts, and only what left. We look first whether it is here already: a cost with the same amount, paid up to 3 days after or 7 days before, or a regular cost that was due within a week and costs about the same. Else the owner says once what it was for (17.9), and that counts for everybody with the same name in the line of the bank, back and forth. A check has no name, so each one is asked.
- **Not a cost** is the bill of a credit card and money that moves to another account. What was bought with the card is the cost, so the card can be connected, too.
- **How much is in the bank** is the sum of all connected accounts. A card holds nothing. As long as one of them does not say it, we write nothing.
- **It is read in the name of the person who pressed “Connect”.** If they leave the team, it stops and the owners get an email. Our own code can see that a source exists and whether it answers, and no number of it (`connection`). The keys to the other company lie in a table of their own, closed with a key that is not in the database.
- **Trouble.** No answer: we ask again every hour, and the page says so. A key ended before its time: we ask for a fresh one and try once more. They do not let us in anymore: one email (5.83), and “Connect again” brings everything since then.
- **“Disconnect”** gives the key back. What came in stays.

## 4. The rhythm

| When | What | Page |
| --- | --- | --- |
| First day, 5 minutes | Three questions: beans, the shop, last week | 18.1 to 18.5 |
| Monday 7:00 am | Everything is in: the review by email, what you kept and three things to do. Something is missing: we ask for it | 5.59, 5.71 |
| Monday, 2 minutes | Four numbers typed, or a file. The review opens at once, and the other owner gets the email | 18.8, 15.1 |
| Same hour | A batch lost more than usual; money will get tight | 5.63, 5.64 |
| When a date comes near | Green to order, tax due | 5.60, 5.61 |
| First Monday of a month | The month, with two notes: what went well, what to change | 15.2, 5.62 |
| January | The folder for the accountant | 17.8, 5.65 |

At most one email a week that is not urgent. Everything that can wait, waits for Monday.

**How it behaves**

- The Monday job runs on Monday from 7:00 am on and all of Tuesday, so an hour in which we were down skips no review.
- A typed number is asked about once when it is twice the average of the last four weeks or more, or half of it or less, and that average is $50 or more (`looksLikeASlip`).
- A regular cost with another amount ends the old row the day before the new one begins (`changeRegular`), on 17.4 from its next day on, in the set-up (18.3) from today on. So last year keeps its rent. Only what was typed today is a slip and is written over **(proposed)**. One that is emptied in the set-up had its last day yesterday.
- A payment for a loan becomes two: the interest is a cost, the rest is not.
- “I filed it” writes down the payment and keeps the sheet as it was filed. What comes in later for those days is not on the next sheet either. The page of both names it in dollars and in tax, and says to ask the accountant how the state hears of it **(proposed)**.
- The sheet names every day without a number at each of their places, also from before they told us anything. A shop that only sells here has a sheet, too. After the last day nothing comes off for filing on time.
- “Pay when it arrives” is suggested for an order of green only if it lifts the lowest day by $200 or more.
- “Let us look” ends at 9:00 pm in the time of the shop. With less than an hour left until then it is 24 hours. One of us sees the same pages as the owner, not “Download everything”, and each page we open stands in our log once a day.
- Staff with the switch for the review read the review as it was written on Monday, not the live numbers. Staff who count green do not see how many pounds the books expect.
- A regular is quiet when twice the usual time is over and they were never away so long before. After 60 more days they leave the list: then they have gone, and a message is late **(proposed)**.

### The three things of the week

`threeThings` in `packages/core/src/business/steps.ts` picks them, never more than three. First what has a date in the next three weeks, the soonest first. Then tips, the one that is worth the most in a month first, and never two of a kind. The review page (15.1), its email (5.59) and the tips on the other pages use the same list, so they never say different things.

| `review_step.kind` | The nightly job finds it when | Worth | Page |
| --- | --- | --- | --- |
| `order_green` | `greenPlan` says that the last day to order is near. One importer, one thing | What the days without this coffee would cost | 16.5 |
| `sales_tax` | A return is due within 10 days and has no confirmation number | | 17.5 |
| `income_tax` | One of the four payments is due within 10 days, only if “put aside” is on | | 17.7 |
| `tax_rate` | From a day in the next three weeks their town takes another rate (`sales_tax_rate`). “From Jan 1 coffee is taxed at 2.50% in Skokie. Here it changes by itself. Tell your register and your own website.” | | 17.5 |
| `license` | The food license ends within 30 days and no new one is here | | 6.6 |
| `page_date` | The green for a coffee ends before the day its page says, and the importer has none left | | 8.2 |
| `cash_tight` | `cashPlan` finds a day under the owner's own line within 28 days | | 16.11 |
| `renewal` | A yearly cost over $500 renews within 60 days. Its day is 30 days before that, while one can still change | | 17.4 |
| `season` | Two weeks before a date on the page Seasons | | 16.13 |
| `batch_loss` | A batch of last week lost more than usual, and nobody wrote down why | The bags that were lost | 16.9 |
| `problem_pattern` | The same mistake of the shop three times in six months | What they cost, for a month | 14.5 |
| `quiet_regulars` | Three or more people who bought at least five times, and twice their usual time has passed | What their bags left in a month | 15.7 |
| `raise_price` | The coffee that leaves the smallest share of its price at the counter, at least 5 points under the middle one, with the same price for 8 weeks | $1 for each bag of a month, if everybody stays. The page says how many can leave (`priceChange`) | 16.12 |
| `menu_order` | One of the two coffees that leave the most is not among the first two on the page. Not a coffee whose green ends | Nobody can say | 8.1 |
| `two_pound` | On their own website one bag in eight of a coffee is a 2 lb bag, and here under one in twenty. Or a coffee sells ten bags a week and has no 2 lb bag | The difference in what is left | 8.14 |
| `coffee_set` | Fewer than half of the people who bought once come back within 8 weeks, and no set is on sale | Nobody can say | 8.21 |
| `bill_jumped` | A bill is 10% and $20 over the average of its last twelve | What it is over | 17.4 |
| `make_it_exact` | In the first eight weeks, for the guess that moves “kept” the most: weigh a batch, count the green, add a bill | What the guess can be off | 18.5 |

Each has one button that does it, and a quiet answer beside it. A tip has “Not now”, and is not suggested again for four weeks **(proposed)**. Something that has to happen anyway has “I ordered it” or “I filed it” instead, because four weeks later its date would be over. Until then it comes back every Monday. A tip that was done rests for eight weeks, because four weeks before and four weeks after are compared. The answers (`done`, `not_now`) are kept in `review_step`. “Remind me in June” (17.4) is the same row with another day in `show_again_on`.

**A review stays as it was read.** `weekly_review` keeps the numbers of the day. A late file makes a new edition, and the page says what changed.

## 5. Who can see it

| Who | Sees |
| --- | --- |
| Owner, manager | Everything |
| Accountant | Numbers, costs, receipts, tax. Orders as amounts without names (`app_order_amounts`, `app_order_bags`, `app_order_refunds`). Changes nothing |
| Staff | Nothing. With one switch the Monday review. They weigh batches and count green, without prices |
| Other roasteries | Nothing, ever |
| We | Nothing, unless an owner opens it for a time (18.6) |

The last line is kept by the database, not by good will:

- `eb_system`, the role of our own code and admin pages, has no right on any of these tables. A test compares the list.
- `eb_numbers`, the role of the nightly job, reads amounts and dates and no name, address or email. It writes only the review, its three things, a weighed loss, forwarded receipts that wait for a yes, and a message that names the roastery and the week.
- One of us can look only through the actor `support`, and only while a row in `support_access` is running. Only an owner can make that row. It ends by itself that evening, and the owner can end it at once. The database refuses more than a day.
- The text of a review email is never stored. The outbox carries only the roastery and the week, and the database refuses anything else there (`only_ids_and_dates`).
- “Send to Joel” (15.1) and “Send to your accountant” (15.2) offer only people on the team who may see these pages anyway. The mail says that a review is there, with a link and no amount.
- “Download everything” (18.6) is put together while the owner waits, and in the owner's name, because our own code cannot read the numbers. Nothing of it stays with us.

What this does not protect against: somebody who steals the API's database password, or our own code acting in an owner's name. See “Limits, stated plainly” in `ARCHITECTURE.md`.

**Fees never depend on these numbers.** The agreement says so (6.7), and nothing in `pricing` reads these tables.

## 6. Tax: what we do and do not do

We add up, remind, and keep the folder. We file nothing for them, and we do not advise. The pages say so (17.5, 17.7).

**The sheet** (`salesTaxSheet`) carries the line numbers of Illinois Form ST-1, in whole dollars like the form ([instructions](https://tax.illinois.gov/forms/sales/salesandusetax/st-1-instructions.html)):

| Line | What | In the example, January to March |
| --- | --- | --- |
| 1 | Everything that came in, the tax included | $40,423 |
| 2 | What comes off: sold to cafés that sell it on, and the tax itself | $9,422 |
| 3 | What is taxed | $31,001 |
| 4a, 4b | Drinks, food to eat now, mugs, filters, at the general rate | $0 |
| 5c, 5d | Coffee beans, at the grocery rate | $465 |
| 10 | Kept for filing on time, 1.75% | $8 |
| 25 | To pay | $457 |

**Not all wholesale comes off** (`wholesaleForTax`, 17.5). A café sells the coffee on, so the shop owes no tax on it. An office drinks it, so its coffee is taxed like a bag at the counter: in the example $372, which makes $6 of tax. That is why the page keeps a short list of who buys wholesale (`wholesale_customer.sells_it_on`) and asks once for each return how much went to those who drink it (`wholesale_taxed`). From 1.2 on the invoices know it.

**The certificate** (Form CRT-61). Without it the state [presumes](https://www.ilga.gov/ftp/JCAR/AdminCode/086/086001300N14050R.html) that a sale was not for resale, and the shop has to prove it some other way. So a missing paper changes no number on the sheet, but the page says whose it is. It is renewed [at least every three years](https://tax.illinois.gov/businesses/crtinfo.html) (`certificateGoodUntil`), and the shop has to [check the café's number](https://tax.illinois.gov/forms/sales/crt-61-instructions.html) at MyTax Illinois. “Ask for it” opens the owner's own mail program with the text ready. We write to no café.

**Rates** are rows in `sales_tax_rate`, by town and first day (`taxRateOn`). Neighbors differ. The state itself takes nothing on groceries since January 2026. What is left is the transit district: 1.50% in Cook County, 1.00% in DuPage, Kane, Lake, McHenry and Will since August 1, 2026, “plus any local taxes” ([bulletin FY 2026-34](https://tax.illinois.gov/research/publications/bulletins/fy-2026-34.html)). The local part is a town's own 1%, never more or less ([bulletin FY 2026-11](https://tax.illinois.gov/research/publications/bulletins/fy-2026-11.html)). Chicago has none, and most suburbs do, among them Evanston, Oak Park, Naperville, Aurora, Elgin, Geneva, Wheaton and Libertyville ([a list from December 2026, not complete](https://www.portebrown.com/newsblog-archive/no-more-state-grocery-tax--but-is-your-town-picking-up-the-tab)). So a bag is taxed at 1.50% in Chicago, at 2.50% in Evanston and at 2.00% in Naperville. Four roasteries on our list are outside the six counties (Oswego, Sycamore, Cortland), where the part for buses and trains does not exist. Everything that is no grocery: 10.50% in Chicago.

One of us looks each town up at the state's rate finder ([MyTax Illinois](https://mytax.illinois.gov/_/)) before its first shop opens (10.8, `missingToOpen` says `tax_rate`), and again on June 1 and December 1, because rates change on July 1 and January 1 and the state announces them in May and November (`townsToLookUp`, 10.16). Nobody ever takes the rate of the town next door. An address outside every town counts with its county. The order keeps the rate it was taxed at (`orders.tax_rate_bps`), so a refund next year gives back the right cents. The rules of the state are rows in `sales_tax_rule`, with the source and the day we checked it.

**Who files for orders here** (`whoFiles`, `market.tax_filed_by`). Until everything sold through us in Illinois reaches $100,000 in twelve months, all shops together, each shop puts these sales on its own form ([flowchart PIO-111](https://tax.illinois.gov/content/dam/soi/en/web/tax/research/taxinformation/sales/documents/pio-111-il-retailer-flowchart.pdf)). We set the tax aside and send it as a payout of its own before it is due (`payout.kind = 'sales_tax'`, 9.2). From the limit on we file, and these orders leave the sheet by themselves. The state asks the question again every quarter ([bulletin FY 2026-12](https://tax.illinois.gov/research/publications/bulletins/fy-2026-12.html)). The order keeps what was true when it was paid (`orders.tax_filed_by`).

**What an order is taxed on** (`orderTax` in `pricing/order-tax.ts`).

- Our $3.00 and points do not lower the tax while the shop files, because we pay them back to the shop ([86 Ill. Adm. Code 130.2125](https://ilga.gov/commission/jcar/admincode/086/086001300S21250R.html)). A $22 bag carries 33¢, with the discount or without.
- Once we file, nobody pays us back, and the tax is on what the customer pays.
- Postage is not taxed when it stands on its own line and people could have picked the coffee up at the same price ([86 Ill. Adm. Code 130.415](https://ilga.gov/ftp/JCAR/AdminCode/086/086001300D04150R.html)). A shop that only ships is taxed on it. The order remembers it (`orders.postage_is_taxed`), and it is on the shop's form.

**Not in the sheet:** taxes that are filed with a city, such as Chicago's restaurant tax, 0.5% of what a “place for eating” sells ([City of Chicago](https://chicago.gov/city/en/depts/fin/supp_info/revenue/tax_list/restaurant_tax.html)). Whether it touches beans from a roastery that also serves drinks is a question for the accountant. The page says that it is not in here.

**Still to confirm by the accountant before the first sale:** the rules above, that coffee beans count as groceries, the city's taxes, and the sheet line by line.

A return has to be filed for every period, also for one without a single sale ([Publication 113](https://tax.illinois.gov/research/publications/pubs/retailers-overview-of-sales-and-use-tax/requirements-for-retailers-who-file-form-st-1.html)). So the reminder comes also when the sheet says $0.

Also checked on 2026-12-23: Form ST-1 is due on the 20th; monthly above $200 a month on average, quarterly from $50 to $200, yearly below. Federal income tax for 2027 is paid on April 15, June 15, September 15 and January 15, 2028, by whoever will owe $1,000 or more. A Form 1099-K comes only above $20,000 and 200 payments, in Illinois above $1,000 and 4.

## 7. How a chart is drawn

- One chart answers one question, and its title is the answer (“Saturday and Sunday mornings carry the counter”).
- The title of a page is an answer too, also in a bad week. `titles.ts` writes it, for the page and for the email about it:

| Page | Usually | Otherwise |
| --- | --- | --- |
| 15.1, 5.59 the week | You kept $1,007 last week | Last week came out even. Last week cost you $212 (15.12). You kept at least $480 last week (18.11) |
| 15.2, 5.62 the month | March left you $3,731 | March came out even. March cost you $310 |
| 15.3 sales | Sales are up 20% on a year ago | Sales are down 8% on a year ago. Sales are where they were a year ago (under 3%). What you sold, week by week (no last year yet) |
| 15.5 bags for the shop | 49 bags a week pay for the shop | The shop needs 49 bags a week, and you sell about 40 |
| 15.10 the goal | $268 a week to go | You are there: $1,215 a week |
| 16.4 green | Order Guji by Monday | Order Guji today. Guji runs out before a new bag can be here. Nothing to order before Apr 30 |
| 16.11 the bank | Enough, but May 1 is tight | Enough on every day. On May 1 you are $640 short |
| 17.5 sales tax | $457, due on Tuesday | $457, due today. $457 was due on Apr 20. File it today. Nothing to pay, but the form is due on Tuesday. $457, filed |
| 17.7 income tax | Put $252 aside this week | Nothing to put aside this week, or: $252 is put aside for this week |

- A week that cost money looks like every other week (15.12): the same list, the last bar on the other side of the line, how many bags would have paid for it, and nothing put aside for tax. What happened once (a repair, a moved roast) is named, and the average of eight weeks stands beside it.
- Each place keeps its color everywhere: Eight Blocks `#2F6FB5`, website `#C96A3A`, counter `#2E9E8A`, wholesale `#B98A12`. What stays with the owner is blue, what goes out is warm gray. Text is always dark.
- Every chart has a table behind it, a tip on each mark, and works at 390 px.
- No gauges, no score, no praise, no red for a bad week. Never two scales in one chart.
- A small number is called small: “6 of 8, too few to say”.

## 8. What comes when

| Version | What |
| --- | --- |
| 1.0 | Set-up, left per bag, the Monday review, month, sales, costs with photos, drinks as one line, sales tax sheet, Eight Blocks numbers, problems and their pattern, accountant's access |
| 1.1 | Green stock, counts, batches, how much to roast, what if, cash plan, income tax, customers who come back |
| 1.2 | Shopify, Square and bank by themselves, seasons (needs a year), wholesale invoices. All of it is built. Shopify works from the first day. For Square we need an account there, and for the bank a yes of Stripe, before the button “Connect” appears |

## 9. Tests that must stay green

`packages/core/src/business/business.test.ts`, `packages/core/src/business/costs.test.ts`, `packages/core/src/business/steps.test.ts`, `packages/core/src/business/titles.test.ts`, `packages/core/src/pricing/order-tax.test.ts`, `packages/core/src/shared/money.test.ts`, `packages/adapters/test/numbers.test.ts`.
