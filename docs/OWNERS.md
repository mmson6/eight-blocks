# Owners: claiming a page and running a shop on it

Written 2026-12-24. The rules live in code and are tested: `packages/core/src/directory/claims.ts` (who gets a page), `packages/core/src/catalog/publish.ts` (what a coffee needs), `db/migrations` (what the database refuses). Page numbers are those of the design file “Eight Blocks for roasteries”. Lines marked **(proposed)** wait for the product owner.

## 1. The states of a page

| State | In the database | What the public sees | What the owner can do |
| --- | --- | --- | --- |
| Nobody claimed it | `listing.status = public_info`, no `roastery_id` | Facts only, with the date we checked | Claim it (6.3) |
| Claimed, no orders | `listing.status = roastery_confirmed`, `roastery.status = page_only` | Their hours, photos, story, price range | Everything about the page, and all the numbers tools. No license, no agreement, no bank (6.19) |
| We typed it in | `listing.status = prepared`, `roastery.status = onboarding` | What stood there before | Look through it, and sign (6.20) |
| Getting ready | `roastery.status = onboarding` | The same page | The seven steps (6.5) |
| Taking orders | `listing.status = orderable`, `roastery.status = active` | A shop | Everything |

A claim makes the `roastery` row at once. That is why the numbers work before anybody sells here.

**An address to print** (`linkNameFor`, `roastery.link_name`). The shop has a short address: eightblocks.market/bluedoor. It stands on the counter card, on the window and in the QR code, so nobody can change it later, and no other shop ever gets it. We suggest one from the name, never one of our own words or a town. The owner says yes or types another one when the QR page opens for the first time (8.9). Only then it is written.

## 2. Proving that it is theirs

`nextClaimStep` answers one question: what happens now? It is pure, and every path has a test.

| Proof | How | Who settles it |
| --- | --- | --- |
| Email code | To the address on the roastery's own website | The machine |
| Phone code | A voice reads six numbers to the public number. “Call me when you open” is possible | The machine |
| Email link | The button in an email we sent to that address, for example after a visit | The machine |
| In person | We stood in the shop | The machine (we press the button) |
| A word on their website | `eightblocks-4719` anywhere on the page | The machine |
| Instagram | A message from the shop's account | A person, the same working day |
| Business license | The name and address match the page | A person, one working day |

- A code lives 15 minutes and 5 tries. We never send one to an address that somebody typed, only to one that is already public.
- The hash of a code cannot be read by anybody but the server. Six digits can be tried out in seconds once the hash is known.
- **A license is asked only from somebody who wants to take orders (proposed).** For the page alone the proof is enough.

### Somebody already has the page (6.14, 6.22)

1. The present owner always hears about it first and has 3 days (`market.claim_owner_days`) **(proposed)**.
2. “I work there”: the owner lets them in as staff or as an owner, or not. No answer means no.
3. “I am the owner, and this is wrong”: they prove it. If the owner says no or nothing, only the license settles it, and a person looks. “Yes, as staff” settles it only without a license **(proposed)**.
4. Until then nobody can change name, address or bank. Nothing is taken away from the present owner by a claim alone.
5. Whoever asked hears the answer: an invite to the team (5.21), or one email that says no, without a reason.

### The first week

For 7 days (`market.claim_protected_days`) **(proposed)** a new name, address or phone number waits for our look. The trigger `listing_waits_for_us` refuses the change; the screen writes a `page_change` instead. We look within one working day, and the owner hears that it is on the page, or why not. Hours and photos change at once.

### We visited (10.23, 5.56, 6.20)

We sit at their counter with a phone and type the shop in: page and photos, coffees, roast days, pickup, license, tax number. It starts on the page of a listing (10.10, “Prepare their shop”).

- **A copy, not the page.** What we type stands on a second row of `listing` with the status `prepared`, and a `roastery` without an owner hangs on it. So the pages of an owner work for us as they are, with a dark line above them, and nobody outside sees any of it. The public page stays as it was until the owner says yes.
- **What does not open for us:** the signature, the bank, the numbers, their own customers, the short address, and their own store. Each call that may be used while we type says so in its contract (`weType`), and every other one answers as if the shop did not exist. The database asks the same question again (`app_roastery_ids`).
- **One email with one button** (5.56). The button proves the address. Somebody new comes in with the first press, without a code. Somebody who has an account types a code as always, because their orders and cards hang on it. Another address makes the older button useless.
- **From the first press on it is closed for us.** The owner looks at each line, changes what is wrong, and signs with their own name, all on one page (6.20): one press makes the page public, keeps the signature and asks for the opening. Or “Only keep my page, no orders”. Then the page is public and nothing is signed.
- **Nobody wants it:** “Delete it now” stands in the email and “I do not want it” on the page. Without an answer everything we typed is gone 14 days after the email (`PREPARED_DAYS`), with its photos. It stands with what we told them (10.10), so nobody types it in again next month.
- Somebody who proves in another way that the page is theirs (6.4) gets what we typed, too.

Table `prepared_shop`. Tests: `apps/stage/test/ours-prepared.test.ts`.

### Not theirs, or not wanted

- “Something on this page is wrong” (6.23): anybody, no account. Fixed within two working days.
- “This is my roastery, and I want the page removed”: taken down the same day, then we check who asked.
- Roasting at home (6.24): not yet. A shared licensed kitchen counts.

### Our desk behind the directory (10.9 to 10.12)

- A new listing is a `draft`: not public. It is public when one of us ticks “I compared it with their website today”. The day stands on the page. After 180 days we look again (`CHECK_AGAIN_DAYS`) **(proposed)**.
- It needs a name, a town, a ZIP code, and a website or a phone number. The same website or the same name is refused, unless we say “this is another one”.
- A listing with an owner is not ours to edit. We decide only what they asked for: a new name, address or phone number (`page_change`). Yes writes what waited. No puts the old one back, if the new one was live already.
- “Remove my page”: down at once, before we check who asked. The name stays on a private list, so a file of ours does not bring it back. Not while a claim waits. Putting it back makes a draft of it.
- Photos: only ones we took, or that they gave us, with a note who said yes and when. Eight at most. Never one from their website.
- Our own list (CSV) comes in as drafts only, once, and the points on the map are looked up afterwards.
- Whoever told us about a roastery hears it when its page is public, or why not.
- Activity (10.11) counts each person once a day. Most asked for stands first, then most viewed. Whoever pressed “Stop these emails” gets no draft from us (10.12).

## 3. From the page to the first order (6.5 to 6.9, 6.21)

Seven steps in any order, saved as they go: business details and license, coffees, roast days, pickup and shipping, the page, agreement, bank. The business details ask for the shop's tax account at the state (`roastery.tax_account`, 6.6), because until $100,000 the shop files the sales tax for its orders here. No other shop and no visitor can read it. Whoever sells over a counter should have one already. A roastery with several shops names one pickup place for now, the one people pass most **(proposed)**. The bank can wait until 14 days after the first order; until then the money waits at Stripe.

**What it costs, before anybody signs** (`planToOffer`, 6.7, 6.20). The agreement shows this shop its own fees. The first ten (`market.partner_places`) read that they are early partners: 20% instead of 25% on a first order we bring, for six months (`market.partner_months`) from the day they open **(proposed)**. Everybody after them reads the standard plan. The signature keeps the plan and the months (`roastery_agreement`). The clock job that opens the shop writes the plan with its last day (`lastDayOf`), 5.20 names that day, and 5.27 comes 30 days before it. We can give a shop something cheaper at any time (10.8). The database refuses to open it on something dearer (`opens_on_signed_plan`).

**Which paper is the right one** (`licenseOf`, 6.6, 10.8). The one for retail. The state says that food sold directly to consumers, online too, is a retail sale and belongs to the local health department ([Illinois](https://dph.illinois.gov/topics-services/food-safety/manufactured-food.html)). So a license for wholesale alone is not enough: everybody who orders here drinks the coffee. The lawyer reads this sentence. Looked up on December 24, 2026:

| Where they roast | The right paper | It ends |
| --- | --- | --- |
| Chicago | Retail Food Establishment license of the city. It covers wholesale too ([retail](https://www.chicago.gov/city/en/depts/bacp/supp_info/retailfoodestablishment0.html), [wholesale](https://chicago.gov/content/city/en/sites/chicago-business-licensing/home/wholesalefood.html)) | After two years. The end stands in the city's [public list](https://catalog.data.gov/dataset/business-licenses) |
| Chicago, in a shared kitchen | Shared Kitchen User license, in the roaster's own name ([Chicago](https://chicago.gov/content/city/en/sites/chicago-business-licensing/home/wholesalefood.html)) | It stands on the paper |
| Evanston | Food Establishment License of the city ([Evanston](https://cityofevanston.org/business_detail_T7_R345.php)) | December 31 |
| Oak Park, Skokie, Stickney Township | A paper of their own: the county does not inspect there ([Cook County](https://cookcountypublichealth.org/environmental-health/food-safety-resources/)) | Ask the town |
| The rest of Cook County | The town's food license, or the county's outside of towns ([Cook County](https://cookcountypublichealth.org/contact-us/permits-and-licenses/retail-food-establishment-application/)) | Every year. Ask the town |
| DuPage | Permit for food establishments of the county ([county code](https://ecode360.com/13979593)) | November 30 |
| Kane | Food Handling Permit of the county ([Kane County](https://health.kanecountyil.gov/Pages/Fees.aspx)) | December 31. With a higher fee it can still be paid in January |
| Will | Annual permit of the county ([county code](https://codelibrary.amlegal.com/codes/willcounty/latest/willcounty_il/0-0-0-53274)) | December 31 |
| McHenry | Food health permit of the county ([McHenry County](https://www.mchenrycountyil.gov/departments/health-department/environmental-health/applications/food-health-permit-renewal)) | April 30 |
| Lake | Permit of the county's health department ([Lake County](https://www.lakecountyil.gov/3916/Permits)) | Not found on its pages. Ask |
| Kendall and DeKalb: Oswego, Sycamore, Cortland | Permit of the county | Not looked up yet. Ask |
| Anywhere, for wholesale alone | Permit of the state ([Illinois](https://dph.illinois.gov/topics-services/food-safety/manufactured-food.html)). **Not enough here** | December 31 |

In many suburbs every license ends on the same day, and the new paper often comes weeks later. Without a rule our nightly job would stop half of the suburbs on New Year's Day. So the receipt for the renewal carries the old license 30 days further, once **(proposed)** (`RECEIPT_DAYS`, kind `renewal_receipt`).

Then we look once, within one working day, so the first customer sees no typing error. We also look up what the town takes as sales tax on coffee, because towns differ (`taxRateOn`, NUMBERS.md, section 6). We answer with a list of what to fix, never with “no”. The page opens on the day they chose, and everybody who pressed “Tell me when” gets one email.

**Opening** (`opening_check`, `missingToOpen`). The owner names a day and sends it to us. We answer “yes”, or what has to change (5.43). On that day a clock job opens the shop, if nothing is missing: a license that holds on that day, the tax account, a phone number for customers, the signed agreement, one coffee on sale, pickup or shipping, our look, and that we have looked up the sales tax of its town (that one is our task, not theirs). The page names everything that is missing at once, so nobody is sent back twice.

**Staying open** (`mayTakeOrders`, asked every night). Four things stop new orders by themselves, and the owner cannot switch them back on until the reason is gone (`roastery.held_because`):

- The food license ran out. We write 30 days and 7 days before (5.26), and on the day after (5.33).
- No bank 14 days after the first order (`market.bank_days`) **(proposed)**. We write on the first Friday with money waiting, and again a week later (5.77).
- A new agreement whose first day has come, and nobody signed it. We wrote 30 days before (5.27).
- The yearly question has no answer (see below).

In all four cases the page stays, paid orders go on, and money waits at Stripe. Today starts with the reason and the one button that ends it (7.23), and so it does when the owner paused the orders. Whether a shop takes orders is one column, `roastery.takes_orders`: active, switched on by the owner, and not held by us.

**Once a year: is this still right?** (5.80, 9.9, `details_check`, `detailsStep`). On the first Monday of January the owner looks at seven lines: legal name, address, phone, email, tax number, bank, license. One tap says that all of it is right, with their name on it. No answer in 10 days: we write once more. No answer in 10 more: new orders wait until it is there. The law asks this of marketplaces for sellers with 200 orders and $5,000 in a year ([15 U.S.C. 45f](https://www.law.cornell.edu/uscode/text/15/45f)). We ask every shop that takes orders, because the tax form of January needs the same lines.

**A change in between.** After the first week a new name, address or phone shows at once. Only an address in a town whose sales tax nobody has looked up waits for us, as the first day of a shop does. The database writes a `page_change` by itself for the others, so that one of us checks it within 10 days: a new phone with a call and six numbers, a new address with the new license. A new email needs a code before it counts. Legal name, tax number and bank are changed at Stripe, which checks them.

**What we may not do to them.** A higher fee or a new agreement starts 30 days after our letter at the earliest **(proposed)**. Whoever gives notice before that day keeps the old one until the last order: FLOWS.md, part 7.

**A test order** (7.2, 7.22). Before the first real one the owner goes through an order from both sides, and so can whoever stands at the counter. It costs nothing and counts nowhere. A shop without a counter prints a label with “Test” on it, so its printer is tried, too. How: `FLOWS.md`, part 2.

**Whom to call first** (10.11, 10.12). Pages that have not joined. The one most people asked to hear from stands first, then the one most people looked at. `listing_contact` holds each email, call and visit with its day, so nobody hears the same thing twice. We send no sales email from here: the operator copies the text into his own mailbox.

**A coffee that waits for a roast day** (`putOnSale`). Most people type their coffees first. Before the shop opens, a coffee that lacked only the day goes on sale with the first day it is chosen for. The first day of a shop starts with all its coffees chosen.

### What we decide about a shop (10.7, 10.8)

- **Its papers.** One of us compares the license once and types until when it holds. “Not this one” sends our words.
- **Our yes before it opens.** Refused while anything is missing: a license that holds on that day, the tax rate of its town, a phone number, a coffee, a way to get it. “Something has to change” sends our words, and the owner sends it to us again.
- **Its fees** (`setPlan`, `firstDayForPlan`). A cheaper plan can begin any day, and after its last day comes back what counted before. A dearer one begins 30 days after our letter at the earliest. Before the shop opens only something that is not dearer than what the owner signed. Whoever gave notice, or got ours, keeps the plan of that day until the last order, unless the new one is cheaper.
- **We stop new orders** (`held_because = 'us'`): at once, with words that the owner reads in an email and on Today. Paid orders go on. “Let orders go on” asks the rules once more (`holdsNow`).
- **We end the work**: 30 days after our letter, the same as the other way round. At once only if somebody could be hurt, or a name or a license was not true. Only we take our notice back.
- **The page of somebody who should not have it**: if it never sold anything, it is nobody’s again. The team is out, and nobody sees the page until one of us has compared it.
- **They come back**: their page and coffees are still there, and they sign again. Somebody who has bought the roastery meanwhile, and shows us the license, begins anew: nobody else is on the team, and the name, the tax account and the bank are theirs (`beginsAnew`) **(proposed)**.
- **Looking at their numbers**: only while the owner allows it (18.6), until that evening. We read the owner’s own pages, change nothing, and each page is written down once a day.

Each step stands in the log with the name of who did it. A helper (`answer_customers`) looks at papers and openings and can stop orders; fees, ends and pages need “everything”.

## 4. A coffee

### What it needs (8.12, `missingToPublish`)

Name, one of three tastes, a price, and a roast day or bags that are ready. If something was added to the beans: the list of ingredients. If it says organic: the certificate. Everything else can come later and shows nothing while it is empty.

We point out, and do not stop: no photo; a price per gram far from their other coffees; words that send people elsewhere (a web address, a phone number) (`warningsFor`).

### Where each field is kept

| On the page | Table and column |
| --- | --- |
| Name, taste, roast, notes, words | `product.name`, `flavor_family`, `roast_level`, `tasting_notes`, `description` |
| Decaf, organic, flavor added, ingredients, allergens | `is_decaf`, `is_organic` + `organic_paper_id`, `is_flavored` + `ingredients`, `allergens` |
| Origin, producer, process, variety, grown at, harvest | the columns of the same names (`grown_at` for the height) |
| Best from and until, days after the roast | `best_from_day`, `best_until_day` |
| Most bags in one roast; on sale from, until | `max_bags_per_roast`; `on_sale_from`, `on_sale_until` |
| Sizes, price, grinds, on sale | `product_variant.grams`, `price_cents`, `grinds`, `available` |
| Ready bags | `product_variant.ready_quantity`, `ready_roasted_on` |
| Roast days | `product_roast_day` |
| Brew recipe, one for each way to brew | `brew_recipe`, steps as `[{at_s, pour_to_g, text}]` |
| Photos | `product_photo`, with why we turned one away |
| Set of coffees | `product.kind = set` and `product_set_item` |
| Mugs and other things | `counter_item`: shown, paid at their counter, never sold here |
| What it is made of, loss, bag cost | `coffee_made_of`, `coffee_loss`, `bag_cost` (only for the owner's eyes) |

### Changing it

- **Price:** counts for new orders. An order keeps its price. A bag that somebody has not paid yet shows the new price before they pay (2.9). Each change is written to `price_change` by a trigger, so “what happened after I raised it?” has an answer.
- **Several at once** (8.16): the server first answers with the result, then the owner presses once.
- **Sold out, season over, off the page** (8.11): three different things. Bags already ordered stay in the roast.
- **Archive or delete** (8.17): a coffee that was ever sold can only be archived. The database refuses to delete it.
- **Copy** (8.2): everything but photos, ready bags and lot. Starts as a draft.
- **A set gets other coffees** (8.21): sets that are packed already hold the old ones, so they leave the page. The form says so before. What somebody has ordered stays what it was (`order_item.made_of`).

### Bringing them in (8.4, 8.5, 8.23, 8.24)

A Shopify address, a file from Shopify, Square, Squarespace, Wix or WooCommerce, a spreadsheet, or a photo of the label. Always drafts, never published by an import. Mugs, gift cards and things without a price are left out and listed. Unclear sizes (“bag”, “lg”) are asked once and remembered (`import_memory`).

### Their own store changes (8.20)

Once a night we read the public product list, if the owner switched it on. Differences wait in `store_change`. Nothing is taken without a yes, except small price changes if the owner allowed them up to an amount. **Stock is never taken over**, because their store does not know what we sold.

## 5. Roast days (8.6, 8.18, 8.19)

- A day has: how often (every week, every other week, once), when orders close, when pickup starts, when boxes leave, which coffees, and the most bags for Eight Blocks.
- Orders can also close on the morning of the roast itself, for shops that roast every day. Their followers then hear the morning before.
- Pickup starts only on a day with opening hours, and a bag waits until a day with opening hours (`nextOpenDay`, `holdUntil`). So a roastery that opens only on Saturdays works, too.
- A change counts from the next open roast. A roast that already has orders keeps its times.
- **Moving a whole roast** writes to everybody in it. Each person can take a full refund instead. Saying nothing means yes, but only once: whoever was moved before gets the money back unless they say yes. For orders by internet that is the law (FLOWS.md, part 1). The page says how many that would be (8.19).
- **Cancelling a whole roast** is “cannot make it” for each order in it: the next roast, another coffee, or the money. Saying nothing means the money.
- **The day it leaves stays empty** (`roast.off_because`). The plan says “every Tuesday”, and each night the next four weeks are filled up from it. A Tuesday whose roast was called off or moved is not filled again, only by hand: “Add a roast”, or the roast moves back. A Tuesday that was only closed for some days, or in a plan that changed, has its roast again as soon as the plan has that day. An empty roast gets its times anew when the hours or the plan change, as the same row, so the bags of cafés, regular orders and what the shop typed for itself stay in it. One that was moved keeps its times, and so does one whose orders have closed.
- Nothing moves into a roast that is done.
- A coffee whose last roast day is taken away leaves the shop and says why on its page.

### When nobody presses the button

Customers read “Ready on Wednesday, 10:00 am”, and that is only true if somebody says so. So the shop is asked **(proposed)**: at 6:00 pm on a roast day without “All roasted” (5.79, with three buttons in the email), and again when pickup starts without “Ready”. The customer's page then says “It is not ready yet” (3.43). 24 hours later the customer may take the money back, and it counts as an order the roastery cancelled. The rule is `overdue` in `packages/core/src/orders/overdue.ts`.

### Days off while bags wait

A bag that waits for pickup when the shop closes (8.10) waits as many days longer as the shop is closed, and its customer gets one email with the new last day. The same goes for new hours or a new address.

A single closed day (8.16, 8.26) needs no moved roast. What would be ready on that day is ready on the next open one, at the same hour (`roast.pickup_from`, and the hour that was planned stays in `roast.pickup_was`). If the day is as usual after all, the planned hour counts again.

### A bag nobody came for

After 7 days the order closes and the shop is paid. It keeps the bag for 7 more days (5.78): the customer may still come, or pay to have it mailed, and then a new order line “to ship” appears on Today. After that the bag belongs to the shop.

## 6. Who may do what

| | Owner | Manager | Staff | Accountant |
| --- | --- | --- | --- | --- |
| Today, roast plan, orders, hand over, labels | yes | yes | yes | no |
| Mark sold out, add ready bags, weigh a batch, count green | yes | yes | yes | no |
| Coffees, prices, photos, roast days, page | yes | yes | no | no |
| The agreement, the yearly question | yes | reads it | no | no |
| Numbers, costs, tax, payouts | yes | yes | only the Monday review, if switched on | look only |
| Customers' names on orders | yes | yes | yes | no |
| The list of customers, news to followers, the scorecard (13.1 to 13.3) | yes | yes | no | no |
| Team, leaving, handing over, letting us look | yes | no | no | no |

The database holds this, not only the screens: `app_roastery_ids('staff' | 'manager' | 'owner' | 'numbers' | 'review' | 'member')`, and the trigger `staff_only_marks_stock` for the two tables where staff may change one column and not another. A roastery always has at least one owner (`roastery_keeps_an_owner`), so a hand-over is one transaction: add the new one, remove the old one.

One email can open several shops, mostly an accountant's. After signing in it chooses one (9.8), and every page shows only that one.

**Everything of theirs, as files.** An owner can take it all at any time (18.6), as tables (`everything`): coffees, orders, payouts, their own customers, sales, costs, green, batches, sales tax, typed numbers, notes and events. Pictures and receipts stay on their pages. Whoever stops selling here and asks for it (9.6) gets the way to it in the last email (5.40). The page stays open to its owners, and only the shop is closed. Customers we brought are in the orders with their first name, as on the pages, and without an address.

## 7. Tests that must stay green

`packages/core/src/directory/claims.test.ts`, `packages/core/src/catalog/publish.test.ts`, `packages/adapters/test/owner-tools.test.ts`.
