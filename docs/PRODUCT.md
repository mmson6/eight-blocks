# Eight Blocks: product brief

Status: decisions as of 2026-12-24. Items marked **open** or **(proposed)** are not decided. The details of three subjects are in their own files: `OWNERS.md` (claiming a page, coffees, roast days, team), `PROBLEMS.md` (every report and who pays), `NUMBERS.md` (sales, costs, tax, planning).

## What it is

Eight Blocks is a marketplace for local coffee roasteries, starting in Chicagoland. A customer finds roasteries near them, orders beans with the roast date on every bag (roasted after the order comes in, or roasted within the last few days and ready now), and picks them up or has them shipped. One account and one payment work across every roastery.

Eight Blocks never touches the coffee. Each roastery roasts, packs, and hands over or ships its own orders.

## Who it is for

- **Customers:** people who buy whole-bean coffee and want it fresh from a roaster nearby.
- **Roasteries:** small independent roasters. Some have no online store; about half of Chicagoland roasters already run their own Shopify store. **The goal is that they use Eight Blocks instead of it** (Mike, December 31, 2026). Big ones may keep both. It is also the place where they see what the whole business kept, from every place they sell. That is the reason to open it on a day without an order.

**What a roastery still misses here when it closes its own website,** in the order in which it comes: goods for sale besides coffee (a mug, a shirt), a page with a look of its own, a web address of its own, mail to other states, then gift cards and discount codes of its own. Every new feature is measured by this goal.

## Principles

1. Say exactly when. Every screen shows real computed dates, for example "Roasts Thu Nov 12 · Pickup from Fri 10am".
2. Rates and rules are data. Fees, discounts, and points are rows in tables that the operator edits in the admin screen. No rate is hard-coded.
3. A roastery's own customers cost it nothing. We charge only for customers we bring.
4. Quiet interface. No pop-ups, badges, or promo banners. Guest checkout with just an email.
5. Only facts about roasteries that have not joined. Never present a non-partner as a partner.
6. The owner's numbers belong to the owner. We cannot see them, and fees never depend on them.
7. Every number says where it comes from, and a missing number is called missing. We never fill a gap.
8. The customer is helped first. Who pays is settled afterwards.

## Glossary

| Term | Meaning |
| --- | --- |
| Market | A metro area we operate in. Chicagoland is the first. Every listing, roastery, and neighborhood belongs to one. |
| Listing | A roastery's page in the directory. Every Chicagoland roastery has one, joined or not. |
| Claim | The owner proves that a listing is theirs. From then on they edit it. It costs nothing and needs no agreement. |
| Page without orders | A claimed listing whose owner does not sell here yet, or never. |
| Roastery | A listing that has joined and can take orders. |
| Checkout | One payment by one customer. Can include several roasteries. |
| Order | The part of a checkout that belongs to one roastery. Pickup or shipping, fee, refund, and payout all live on the order. |
| Acquisition | Who brought this customer to this roastery: `platform` or `roastery`. Set once per (customer, roastery) pair at first touch and never changed. |
| First order / repeat | The customer's first order at that roastery, or any later one. |
| All-in cost | Commission plus card processing fee, as the roastery experiences it. |
| Batch | One load of the roasting machine. Two batches make one roast day. |
| Loss | The weight that leaves as water while roasting, in percent. |
| Left per bag | What stays from one bag after beans, bag, label, card fee and commission. Accountants say contribution margin. |
| The shop | Costs that come whether or not a bag is sold: rent, wages, insurance. Accountants say fixed costs. |
| Kept | Everything left per bag, added up, minus the shop. Before the owner's own pay and income tax. |

## Business rules

### Fees

Commission depends on acquisition and on whether it is the first order at that roastery. Card processing (2.9% + $0.30) is borne by the roastery on top of commission.

| Plan | Platform-acquired, first order | Platform-acquired, repeat | Roastery-acquired | Used for |
| --- | --- | --- | --- | --- |
| `standard` | 25% | 10% | 0% | Default |
| `partner` | 20% | 10% | 0% | Early partner roasteries: the first 10, for 6 months each **(proposed)**. The agreement says so before the shop signs, and it goes back to `standard` by itself |
| `friend_trial` | 0% | 0% | 0% | The first partner roastery during the trial period |

On a $22 bag under `standard`, the roastery receives $15.56 on a platform-acquired first order, $18.86 on a repeat, and $21.06 on its own customer. An early partner receives $16.66 on a first order. Quote these all-in numbers to roasteries, not the bare percentages.

**What commission is charged on.** The item subtotal at list price. The first-order discount does not lower it, because the platform pays for the discount. Shipping and sales tax are not part of it: shipping is the roastery's postage cost passed through, and tax is not the roastery's money. Example: a $22 bag shipped for $5.50 with the $3 discount pays commission on $22.00, not on $19.00 and not on $27.50. (Decided: the discount part on 2026-11-11, shipping and tax on 2026-11-12.)

### First-order discount

- $3.00 off, shown as an instant line in the cart, on a customer's first order at a roastery. The amount, its first and its last day are set on 10.14, and no page types it by itself.
- Applies only when the platform earns the first-order fee on that order. Never on roastery-acquired (0%) orders.
- Funded by the platform. The roastery is paid on the list price.
- Capped at the platform's fee on that order. Once per customer per roastery.
- Not a first order if the account, the card, or the shipping address has ordered from that roastery before. A new email plus a new card plus pickup can slip through; we accept that at $3 an order.

### Points

- 1 point per $1 spent. 50 points = $1 (a 2% return).
- "Spent" means the item amount after discounts, without shipping or tax, rounded down to whole points. Example: items $64.00 with a $3.00 discount earn 61P. (Decided 2026-11-12.) Shown as points with dollars beside them: "22P · $0.44".
- No points on orders where the platform's fee is 0%.
- Points are earned on discounted orders. They end 12 months after the last order, or after the last points we gave by hand.
- Counted over the whole payment, not for each shop: $19.40 and $41.90 are 61P, not 60P.
- "Use 184P" at checkout is off until somebody switches it on, and then uses as many as fit. Points pay for coffee, never for postage or tax, and at least 50¢ stays on the card, because Stripe charges nothing smaller.
- A point is always worth whole cents: 100, 50, 25, 20 or 10 points for $1.
- Each number is a row we can change on 10.14. An order keeps the numbers of its day.

### Bringing a friend (version 1.2)

- “Bring a friend, both get 150P” (12.10). The link is eightblocks.market/hi/dana: the first name and nothing more, because everybody can read it. Whoever comes second is “dana2”. A name without our letters is “friend”.
- Both get the same, when the friend has the first coffee: ten minutes after the hand-over or the delivery, together with the points of the order. How many is `points_policy.for_a_friend` (10.14), as it was on the day of the payment. With 0 nobody can invite, and every link leads nowhere.
- A friend is somebody new: no order before by this account, this email, this card or this address, and not the person who sent the link (`invitePoints`). An order that was paid back before anybody had the coffee does not count as one. Somebody can still trick us with a new email, a new card and a pickup; we accept that at $6 for a first order.
- The browser remembers the link for 30 days (`INVITE_KEPT_DAYS`). The first payment counts, whatever is in it.
- A friend without an account can make one later, up to a year: the points wait. Their thank-you page says so.
- Twenty friends in twelve months bring points to one person (`FRIENDS_A_YEAR`) **(proposed)**. After that only the friend gets them, so a link on a page for coupons costs us half.
- The one who sent the link sees how many came, never who. The friend sees a first name.

### What I have tried (version 1.2)

- One line for each coffee somebody has had (12.8), in three groups: “What do you say?”, “Would buy again”, “Not for me”. What they say counts. Without a word, money back for the taste is a no, and buying it twice is a yes (`opinionOf`).
- A note is only for its owner. Not for the roaster, not for us in the admin pages, and it is in the copy of their data.
- One person has one opinion about a coffee. Another mind changes it for every bag they had, also in the totals of the shop, where five bags of one person are one answer (`app_taste_totals`).

### Gifts (version 1.2)

- “Send it as a gift” stands on the page of every coffee that has a roast and that its shop ships. One coffee, one box, one card with up to 200 letters. No price goes in the box.
- The giver picks one of the next three roasts, and either types the address or lets the friend say where it goes and how to grind it. Whoever types nothing pays the postage that stands on the page, and it never becomes more.
- It costs what the coffee costs, with the first-order discount and points as on every order. The points are the giver's.
- The friend needs no account and never sees a price. The giver sees the city, never the street.
- No answer: the next roast, one more letter, and after 14 days all the money back. The rules are in `FLOWS.md`, situation 38.
- The page after the box arrived leads to the roaster. The friend is new there: a gift makes nobody a customer.

### Businesses: 5 lb bags for cafés and offices (version 1.2, details in `WHOLESALE.md`)

- A business opens one account and orders 5 lb bags from any roaster near it that offers them. The first order at a roaster asks for its yes; after that an order is an order. Regular orders come every 1, 2 or 4 weeks, with an email the day before orders close.
- A business that the roaster brought along costs it **nothing, for good**, and pays the roaster the way it does today. One that found the roaster here costs **10% of the coffee in the first 12 months, then 5% (proposed)**, and pays us once a month, one invoice for all its roasters. We pass each part on when the money is there. The roaster carries the risk of an invoice that is never paid.
- An office drinks the coffee and pays sales tax. A café sells it on and pays none, while the roaster holds its resale certificate.
- What cafés and offices order here is counted in the owner's numbers by itself.

### Sales tax (2026-12-23, details in `NUMBERS.md` section 6)

- The price on a page is without tax. The exact tax shows on the payment step, on its own line.
- The rate is the one of the shop's town, and neighbors differ: 1.5% in Chicago, 2.5% in Evanston. We look a town up before its first shop opens, and again on every June 1 and December 1.
- While everything sold through us in Illinois is under $100,000 in twelve months, each shop files the tax for its own orders here. We set it aside and send it before it is due. From the limit on we file. The switch is a setting on the market.
- Our $3.00 and points do not lower the tax while the shop files, because we pay them back to the shop. A $22 bag with $3.00 off costs $19.00 plus 33¢.
- Postage is not taxed where people can also pick up. A shop that only ships is taxed on it.
- We read these four rules in the state's own texts. The accountant confirms them before the first sale.

### Attribution

- A customer who arrives through a roastery's QR code or link is roastery-acquired for that roastery, permanently.
- It is recorded at the first order, or earlier if the customer enters their email in the "tell me when you roast" box on the QR landing page.
- QR codes always open the web, never an app-install page.

### Checkout and fulfillment

- Multi-roastery cart, one payment. The cart is grouped by roastery. The customer chooses pickup or shipping per roastery.
- Shipping is charged per roastery and paid by the customer, unless that roastery's free-shipping threshold is met; then the roastery pays.
- The shipping price is the carrier's label rate, calculated by Eight Blocks. Before the address is known a page shows what a box costs to the middle of the market. With the address the customer pays the exact price if it is lower, and never more than the page said **(proposed)**. A roastery cannot set its own shipping charge. This is what makes it safe to leave shipping out of the commission.
- Launch area: pickup, plus USPS shipping within Illinois. Where a market's roasteries may ship is a setting on the market, not code.
- In the bag, tax reads "Added at payment". The exact amount appears on the payment step. (Decided 2026-11-12.)
- Guest checkout needs only an email. The order is complete without verifying it. Opening the "view order" link in the receipt verifies the email. An unverified email grants no access to orders or saved cards.

### Two ways to sell a coffee (decided 2026-11-12)

- **Roast to order.** The page says "Roasts Tue, Nov 17 · order by Mon 6:00 pm".
- **Ready stock.** Bags already roasted. The page says "Roasted Tue, Nov 10 · ready now". The roastery enters how many bags and the roast date.
- A bag may be sold as ready stock only for a set number of days after roasting. The number is a setting per market (starting proposal: 7 days). After that the bags drop off the page by themselves.
- The roast date is always shown, in both cases. No coffee is ever sold without one.
- The home page promise is freshness and a date, not the order of events: "Fresh coffee from roasters near you."

### Next roasts and schedules (decided 2026-12-23)

- "Next roasts" shows three at most: the closest three for a new visitor, or the roasteries a customer follows or bought from. One row is open, a button shows the other two.
- The full schedule is on each roastery's own page. No page shows every roastery's week.

### When something does not go as planned

Every situation and its pages are in `FLOWS.md`, every message and timed job in `JOBS_AND_MESSAGES.md`. The 23 things a customer can report, what happens first, and who pays are in `PROBLEMS.md`. New rules from 2026-12-23, all **(proposed)**:

- Shop closed during its own hours, or a bag that was not ready although we had said so: two more days, free shipping, or all the money back. The customer chooses, the roastery pays.
- Box came back: wrong address, the customer pays new postage. A USPS mistake is on us, and the customer can have the money back instead. No answer within two days: it waits at the shop like any pickup.
- Two dates at one roastery: one trip on the later date (default), or two trips as two orders. The $3.00 and the first-order fee count once.
- An order can be changed until its order-by time: grind, name, pickup or shipping. A bag that was ready when it was sold: until the shop has set it aside.
- Nobody came for a bag: after 7 days the order closes, there is no refund, and the roastery is paid. The bag waits 7 more days. The customer can come, or have it shipped once for the postage. Then it belongs to the shop.
- The shop forgot to press “All roasted” or “Ready”: we ask at 6:00 pm on the roast day and when pickup starts. The customer's page says that it is not ready yet. A day later the customer can take the money back.
- The shop closes while a bag waits: the bag waits as many days longer.
- Points arrive when the customer has the coffee. A refund takes them back.
- A person decides reports over $25, or the third in 90 days.
- The roastery can undo "All roasted" and "Hand over" for 10 minutes.
- "Near" is 40 miles in a straight line. Questions are answered within 4 working hours, Monday to Friday, 9 to 5.
- "Tastes burnt or stale": one report about a roast is on us. From the second report about the same roast, the roastery pays.
- The bag cannot be found, or somebody else took it: the shop has 24 hours to answer. No answer means the customer is right.
- Mold, something in the bag, or somebody ill: the batch leaves the shop by itself, a phone rings day and night, and no deadline counts.
- A new bag for one that went wrong is an order of its own that costs nothing, so it is on the roast plan, gets a label, and can be followed. If the mistake was not the shop's, we buy the second bag from it at its full price.
- After a safety stop the money goes back the next day by itself. Until then one tap makes it a new bag.
- A roastery can stop a batch itself. Everybody who bought it gets a new bag or their money. The roastery pays, we take no commission.
- Boxes the mail lost or damaged: the customer is helped at once, and we ask USPS for the money (lost: day 15 to 60). USPS pays nothing for a box it marked delivered.
- Money back is what the customer paid for that bag, tax included. If nothing in the box was good, the postage comes back too. The $3.00 we had paid comes back to us.
- Somebody would not buy a coffee again: one more tap says why (too sour, too bitter, too light, too dark, tasted old). The roastery sees totals only, from five answers on.

### Browsing by taste

- Every published coffee has one flavor family, chosen by the roastery: fruity and bright, chocolate and nutty, or bold and dark. Customers filter by it from day one.
- v1.1: three questions (12.3): how somebody makes coffee, what they like in a cup, how long a bag lasts them. Each can be skipped, and all of them can be forgotten again.
- What comes of each answer: the taste stands first on their first page ("For your taste"), the recipe for their way of making coffee stands first on every coffee, and we say when the bag at home runs out.
- What somebody buys counts too, unless they switch it off in their account (`yourTaste`). An answer is worth three bags. A bag counts once, twice after "would buy again", and against its taste after "not for me". Without an answer it takes two bags.
- Without an account the answers live in the address of the page. "Remember this" keeps them, and a link alone never changes anything.
- "Runs out around Sat, Apr 17" (12.5): a 12 oz bag makes 18 cups, and the oldest roast goes first. How fast somebody drinks is their answer, and from three deliveries over three weeks on what really happened. We say it at most three days before, only when nothing is on its way, and only with a coffee that still comes in time: the same one, or another one they know (`runsOut`).

### Regular orders (version 1.1)

- One coffee, one size, one grind, every week, every two weeks or every four. “Every month” would be twelve times a year and four weeks are thirteen, so we say weeks.
- It begins with an ordinary payment for the first one. It needs an account, because it can only be stopped by its owner.
- The day before orders for the roast close we write the exact amount, and the bank sets it aside. It is charged when orders close. Until then: skip it, take it after all, change it, pause it, stop it, all on one page and without a letter to anybody.
- The bags keep their place in the roast from the day the roast is known. The shop sees them on its roast plan as “Regular orders add 4 bags when orders close”.
- A price goes down with the next charge, and up only one turn after we said it.
- The $3.00 for a first order counts for the first one only. Points are earned each time, and used only when a person decides it, so never here.
- Our fee is the one of every other order: the first one at a roastery is a first order, every later one a repeat.
- No card that works, sold out, no roast, a full roast, a break: nothing is charged, and we say it. Three times in a row without a card, and it waits for its owner.
- We stop an account: its regular orders end, and what is paid still comes.

### Pickup (decided 2026-11-12)

- Default: the customer gives their name; staff tap "Hand over" on that order. No code to type.
- The customer's order page still shows a short code and a QR code. They are the fallback when two customers share a name, and a roastery can choose to require the code for every pickup.
- The moment an order is handed over, the customer gets an email: "Picked up at 10:42 am. Not you? Tell us." Who tapped, when, and how it was confirmed are recorded and cannot be edited.
- That record and the unanswered email are our evidence if a customer disputes the charge with their bank. It is weaker evidence than a code the customer presented; a roastery that sees disputes can switch to requiring the code.

### Who stands first

- Coffees: what is ready now, the freshest roast first; then the next roast; then the closest roaster; then the roaster's own order of the menu. Roasters: the closest first. On the page of a neighborhood those that take orders here come first, because one can buy there today (1.10).
- Quality can cost a place, from version 1.1 on. A shop that misses a goal of its scorecard two months in a row (13.3) stands behind all others until its numbers recover. After three months new customers do not see it. For the first ten shops the product owner calls instead. The four goals, what counts and what does not: `PROBLEMS.md`, part 8.
- Nobody can pay for a better place, and a shop that pays us more does not stand higher. Customers read it on 11.1, shops on 6.1 and in the agreement (6.7).
- Short lists such as “Three for you” show one coffee from each roaster.
- The rule is code with a test (`catalog/in-order.ts`). A change to it is written to all shops 30 days before, like a change of the agreement.

### A shop and its people (version 1.1)

- **Customers (13.1).** Owners and managers see everybody who bought, whoever came most often first: name, where they came from, how often, when last, what they usually buy. An email address stands there only for people the shop brought itself (its code, its link, its list); everybody else gets “Message through us”, a line about their last order. The file “Download yours” holds only the shop's own people.
- One person is one line: an account and a guest with the same email are the same person. An order that was cancelled or paid back, a test order and a new bag after a problem do not count.
- A regular has bought on five different days (`REGULAR_FROM`). Four bags on one day make nobody a regular. “Not seen in 45 days” is about the last order (`AWAY_DAYS`).
- **News to followers (13.2).** A few words, 400 letters at most, about a new coffee, a fresh roast or closed days. Two in 30 days, so people keep reading them. It goes out at 8:00 the next morning, inside the rule “one message a day”: whoever hears about a roast that morning gets it a day later, for up to seven days. Until it goes out it can be taken back.
- It goes to followers with an account who have “New coffee” switched on. Whoever left only an email asked for roast days and for nothing else.
- No web address, email or phone number in it (`leadsElsewhere`): the button leads to the coffee here. A coffee that is sold out by the next morning is not announced. And we do not tell the same coffee a second time in our own words.
- “Send me a test” goes to nobody but the person who presses it.
- **The scorecard (13.3)** is between the shop and us. `PROBLEMS.md`, part 8.

### A second city (Web 12.11)

- Nothing about it shows while there is one city. With a second one, open or announced, the name of the city at the end of every page and the sheet “Where are you?” lead to `/cities`.
- A town or a ZIP code picks the closest city, and so does the device, whose position never leaves it. Too far from all of them: “Tell me when you open here”.
- “Opening soon” is something we say ourselves (10.16). Whoever asks to hear gets one email on the day it opens.
- A bag can hold coffee from two cities. Each shop still ships only where its own city allows.

### Directory

- Lists the 123 Chicagoland roasteries with a known place (127 were found in research). Joined ones can be ordered from. Others link to their own site.
- Non-joined listings show facts only: name, address, hours, how they sell, a price range with the date checked, and a link to their site (tagged `utm_source=eightblocks`).
- Photos only if we took them, the roastery gave permission, or the roastery uploaded them. No copied descriptions, logos, or per-product listings.
- No rankings and no "best" claims. A listing is removed the same day if the roastery asks.
- "Tell me when I can buy here" collects an email per listing. Those people are emailed when the roastery joins.
- A roastery can claim its listing, edit it, and then turn on ordering from the same screen. See “Claiming a page”.
- Clicking a non-joined roastery anywhere on Eight Blocks opens its listing page on Eight Blocks, never its site directly. The listing page keeps one link to the roastery's own site, and right after it comes “Order today nearby” with roasteries that sell here (1.15).
- Every view, outbound click, notify request, claim start, and click to a nearby joined roastery is stored as a raw event with its time and source. Nothing is thrown away or only counted. These numbers are the opening line of every sales conversation ("we sent you 37 visitors last month") and feed the monthly email to each listed roastery.

### Claiming a page (2026-12-23, details in `OWNERS.md`)

- Seven ways to prove it. A code to the email or the phone number that the shop shows in public takes a few minutes and needs nobody from us. Word on their website, Instagram, a visit, or a license also work.
- The page is theirs in that moment, without a license, an agreement or a bank account. The license is asked when they want to take orders **(proposed)**.
- Somebody already has the page: that person hears first and has 3 days to answer **(proposed)**. If they disagree, only the license settles it, and a person looks.
- In the first 7 days a new name, address or phone number waits for our look **(proposed)**. Hours and photos change at once.
- We can type a shop in after a visit. The owner checks each line and signs. We never sign for anybody.
- Two brakes against misuse are in the database, not only on the screen: nobody can read the hash of a code, and the fields of a protected page cannot be changed.

### Coffees and other goods (2026-12-23, details in `OWNERS.md`)

- A coffee needs four things to go on sale: a name, a taste, a price, and a roast day or bags that are ready. Two more only when they apply: the ingredients if something was added, the certificate if it says organic. Everything else is optional.
- Coffee sets are one product made of others. Mugs and other things can be shown on the page and are paid at the shop's counter, until they can be sold here (“Who it is for”).
- A price change counts for new orders. A coffee that was ever sold can be archived, not deleted.
- A roast that moves: the customer takes the new day or the money. No answer means yes the first time, and the money back the second time. For orders by internet that is the law (`FLOWS.md`, part 1).
- Staff can mark a coffee as sold out and add ready bags. Prices, photos and roast days are for the owner and managers **(proposed)**.

### The numbers (2026-12-23, details in `NUMBERS.md`)

- What the whole business kept, every Monday, from the counter, their website, wholesale and Eight Blocks together, with at most three things to do.
- Sales, costs with receipts, sales tax ready to file, and a folder for the accountant come with the opening. Planning (how much to roast, when to order green, will the money be enough, what if) follows in 1.1, because it needs weeks of numbers first.
- Free, also for a roastery that sells nothing here **(proposed)**.
- We cannot see the numbers. An owner can open them for us until that evening.
- We add up and remind. We do not file taxes and do not give tax advice.

### Catalog import

- A roastery can paste its Shopify store address or upload a file from Shopify, Square, Squarespace, Wix, WooCommerce, or a spreadsheet. Coffee products come in as drafts; equipment and merchandise are skipped and listed.
- The roastery reviews and publishes. After that it manages its catalog on Eight Blocks directly. If it wants, we show each morning what changed in its own store. Nothing is taken over without a yes, and stock never.
- Only run an import the roastery itself started.
- Pushing our orders into a roastery's Shopify admin is **not planned**: Shopify's app review rules do not clearly allow it.

### Notifications

- Every message, when it goes out and whether it can be switched off: `JOBS_AND_MESSAGES.md`.
- Email first. SMS is behind a flag until the business is registered for SMS sending, which needs the company and policy pages to exist.
- Before a roast, followers hear once: at 8:00 am on the last day to order. From a shop with more than two roast days a week they hear once a week, before the roast with a coffee they have bought (`roastToTell`). At least twelve of the 123 roasteries on our list say that they roast to order or every weekday. Before a regular order is charged: at 8:00 am the day before.
- Every email carries our postal address. Every one that sells something stops with one tap, without signing in, for good (4.12).
- “Would you buy it again?” comes once for each person and coffee, not after each order.
- Nothing between 9 pm and 7 am, and at most one message a day besides a customer's own orders. One exception: “Please do not drink this one” goes out at once, day or night.

### Other

- No equipment or consumables of our own. A roastery's goods are its own: today it shows them on its page, and people pay for them at its counter.
- Roastery terms include an anti-circumvention clause (no inserts steering our customers to the roastery's own site; no off-platform marketing to contacts gained through us). Wording needs a lawyer.
- Only roasteries with a licensed commercial facility.
- Next to every coffee stand the name, address and phone number of the seller, and “Report a concern”, which also has a phone number.
- Once a year, in January, each shop says that its name, address, bank and tax number are still right. Without an answer in 20 days new orders wait. The law asks this of marketplaces for bigger sellers; we ask everybody.
- **When we change a rule:** a higher fee, a new agreement and new terms start 30 days after everybody was told **(proposed)**. Orders that exist keep the old rule. What the law asks and where it is kept: `FLOWS.md`, parts 7 and 8.

### The numbers of our own (10.29)

One page, `/admin/numbers`, to look at once a week. It is counted from orders that went through us, and from nothing of an owner's books. With fewer than 20 of whatever is counted it shows the number and says “Too few to say”. The marks stand in one place, `packages/core/src/quality/how-it-goes.ts`.

| Number | How it is counted | Good | A warning |
| --- | --- | --- | --- |
| Orders each week | Whole weeks, Monday to Sunday. A new bag for a broken one is no order | More than the week before | Three weeks, and not one better than the week before them |
| They come back | People whose first order was 60 to 120 days ago: how many ordered again within 60 days | 30% or more | Under 20% |
| Ready on time | Orders due in the last 30 days: ready, or with the mail, when the page had said so | 95% or more | Under 90% |
| People nearby pick it up | Orders of 30 days from within 5 miles of the shop: picked up, and not shipped. Whoever picks up counts as near | Half or more | Under a quarter |
| Regular orders that stopped | Of those that ran 30 days ago: how many have stopped since | 7% or less | More than 10% |
| The largest shop | Its part of all orders in 90 days. Nothing while only one shop has orders | Up to 40% **(proposed)** | More than half |
| A new customer | People who bought for the first time stand under the weeks. What was paid for ads is not in the software: divide it by them | $25 or less | More than $50 |

### What broke (10.30)

One page, `/admin/mistakes`: what our own programs could not do in the last 30 days, the open ones first. Each line says where it was, what the program said, how often, and the word that finds the rest in the log. We hear of each once, and again if it comes back after one of us called it fixed (`JOBS_AND_MESSAGES.md`, part 4). It never says whom it hit. The visitor read “This did not load. That is our mistake, and we already know about it”, with a button that loads the page again.

## Launch

- One launch: directory and ordering go public together.
- First partner: a friend's roastery, used as the test shop. The friend is a partner roastery, not a co-founder.
- Private beta target: 20 real orders at the first partner with no manual fixes.

## Not in v1

Stamp cards, and an equipment shop. Two mobile apps, for customers and for roasteries, are built and wait for the stores ([`MOBILE.md`](MOBILE.md)). Everything that was planned for 1.1 and 1.2 is built: regular orders, points, taste, gifts, invites, notes, wholesale, and for owners the plan, green coffee, income tax, seasons, and numbers that come in by themselves. A roastery with several shops has one pickup place here for now, the one people pass most **(proposed)**. The numbers count all its shops together.

## Open

- The web address, `eightblocks.market`, is not bought yet. The name is decided: Eight Blocks (Mike, 2026-12-27). The company will be Eight Blocks LLC, its own entity (decided 2026-11-12); a second business would get its own LLC.
- Map tiles and geocoding provider.
- Everything marked **(proposed)** above. The list with the other choice for each is in the guide for owners, tab Decisions, with a copy in `blueprint.md`.
- Who answers customers on weekdays between 9 and 5. The pages promise 4 working hours.
- Accountant: confirm the four tax rules above, that coffee beans count as groceries, whether Chicago's restaurant tax touches them, and the sales tax sheet (17.5) line by line before anybody files with it.
- Who has to report unsafe food to the FDA or the city, and the wording for a stopped batch (lawyer).
- Whether the table “What the law asks” (`FLOWS.md`, part 8) is complete, and whether we count as the seller of a shipped order under the FTC's rule (lawyer).
- One payment covering several roasteries has one fixed card fee (30¢). How it is shared between them. Proposal: by each order's share of the total.
