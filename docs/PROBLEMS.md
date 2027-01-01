# Problems: every way an order can go wrong

Written 2026-12-24. The table is made from `packages/core/src/problems/handling.ts` (`HANDLING`), which is the truth and is tested. The product owner still has to confirm the lines marked **(proposed)** in `FLOWS.md`, part 4. Page numbers are those of the website design and of “Eight Blocks for roasteries”.

One rule stands above the others: **the customer is helped first, and who pays is settled afterwards.** A customer never argues with a roastery, and never waits for USPS.

## 1. The 23 kinds

| Where | What the customer says | What happens first | What we offer | Who pays | Photo | Too late after | Does the roastery see it? | Page |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Delivery | It is late `late` | Solved at once | new bag or refund | We do, and we claim it from USPS. If USPS never had the box: the roastery | No | 14 days | Yes | 3.37 |
|  | USPS says delivered, but it is not here `not_here` | We look it up or ask the shop first | new bag or refund | We do. USPS does not pay for a box it marked delivered | No | 14 days | Yes | 3.23 |
|  | The box was damaged `damaged_box` | Solved at once | new bag or refund | We do, and we claim it from USPS | Needed | 14 days | Yes | 3.12 |
|  | The box came back: the address was wrong `came_back_address` | Solved at once | send it again or more days | The customer, new postage only | No | 14 days | Yes | 3.20 |
|  | The box came back: a USPS mistake `came_back_carrier` | Solved at once | send it again or more days or refund | We do. USPS pays only for a box that is lost or damaged | No | 14 days | Yes | 3.20 |
| Pickup | The door was closed during the shop’s own hours `shop_closed` | Solved at once | more days or send it again or refund | The roastery | No | 14 days | Yes | 3.21 |
|  | My order was not ready `not_ready` | Solved at once | more days or send it again or refund | The roastery | No | 14 days | Yes | 3.21 |
|  | They could not find my bag `not_found` | We look it up or ask the shop first | more days or send it again or new bag or refund | The roastery | No | 14 days | Yes | 3.32 |
|  | It says picked up, but that was not me `given_to_someone_else` | We look it up or ask the shop first | new bag or refund | The roastery | No | 14 days | Yes | 3.32 |
| The bag | Wrong coffee `wrong_coffee` | Solved at once | new bag or refund | The roastery | Needed | 14 days | Yes | 3.12 |
|  | Wrong grind `wrong_grind` | Solved at once | new bag or refund | The roastery | Needed | 14 days | Yes | 3.12 |
|  | A bag is missing `missing_bag` | Solved at once | new bag or refund | The roastery | Helps | 14 days | Yes | 3.12 |
|  | Too little coffee in it `too_little` | Solved at once | new bag or refund | The roastery | Needed | 14 days | Yes | 3.12 |
|  | Torn, leaking, or badly closed `torn_bag` | Solved at once | new bag or refund | The roastery | Needed | 14 days | Yes | 3.12 |
| The beans | The roast date is older than promised `old_date` | Solved at once | new bag or refund | The roastery | Needed | 14 days | Yes | 3.12 |
|  | It tastes burnt or stale `burnt_or_stale` | Solved at once | new bag or refund | We do. From the second report about the same roast: the roastery | Helps | 14 days | Yes | 3.29 |
|  | It smells of mold `bad_smell_or_mold` | A phone rings, day and night | new bag or refund | The roastery | Needed | Never | Yes | 3.31 |
|  | Something is in the bag `foreign_object` | A phone rings, day and night | new bag or refund | The roastery | Needed | Never | Yes | 3.31 |
| Taste | I do not like how it tastes `not_my_taste` | A tip first, then the refund | refund | We do | No | 14 days | Only as a total | 3.24 |
| Health | Someone felt ill `felt_ill` | A phone rings, day and night | refund | We do | No | Never | Yes | 3.31 |
| Payment | Charged twice `charged_twice` | We look it up or ask the shop first | refund | We do | No | Never | No | 3.33 |
|  | My refund has not arrived `refund_missing` | We look it up or ask the shop first | an answer | Nobody | No | Never | No | 3.33 |
|  | My $3 off is missing `discount_missing` | Solved at once | refund | We do | No | 14 days | No | 3.33 |

The database holds the same list (`problem_report.reason`), and a test fails when the two differ.

**Charged twice** (3.33). A payment here has one key and one charge, so this is a hold of the bank that disappears, or somebody has bought the same twice. The page shows which. If one of us refunds it, the order that is one too many ends, and all of its money goes back, like with any other refund. If nobody has begun to make it, the shop is not paid for it **(proposed)**. The other order goes on.

**Whoever did nothing wrong can have the money back.** A test holds this for every kind. Two have no refund: a wrong address, which the customer typed, and a refund that is on its way already.

**One page answers two reports.** “The door was closed” and “It was not ready” are told on 3.32, and both lead to 3.21 with the same three choices.

## 2. After “Send”: `decideProblem`

In this order:

1. **Safety first.** Mold, something in the bag, or somebody ill: the batch leaves the shop by itself, a phone rings, and nothing waits for a photo, a limit or a deadline (3.31, 10.25). Everybody who works in the shop reads at once what to do with the bags (5.15), also whoever has switched off letters about problems, and the Today page says it until somebody has ticked “Take the bags off the shelf” (14.4, roasters 4.16), for two weeks at most. In the app it takes the large place there, in red, unless somebody stands at the counter.
2. More than 14 days after it arrived: too late, with a way to write to us.
3. Taste was refunded once already: no, with a coffee that may suit better (5.42).
4. A photo is needed and missing: we ask for it (`waits_for_photo`). After 7 days without one the report is closed, and can be sent again until the 14 days are over **(proposed)**. The shop hears of it when the photo is there, and of a report that nobody finished never (`closed_because` = `unfinished`).
5. Over $25 (`market.auto_approve_cents`), the third report in 90 days (`market.person_from_reports`), or something is wrong with the new bag too, or with a bag that they have got money or a new one for: a person decides (3.26, 10.6).
6. Everything else is solved in the same minute (3.13).

**Payment.** Nobody has to know which of the three it is: 3.33 looks up all of them at once, the payments, the refunds, and whether the $3.00 came off. If it was missing, it goes back in the same minute.

**A box that never left.** A late box without a single scan by USPS did not get lost, it was never sent. Then the roastery pays (`neverScanned`).

**Two people, one roast.** `problem_report.product_id` and `roasted_on` are copied from the order, so counting is one lookup. From the second report about the beans (`market.batch_from_reports`) it is the batch: the roastery pays, and its email (5.15) says that two people said the same about this roast and leads to “Stop a batch” (14.3).

**What a new bag is.** An order of its own that costs nothing, so it is on the shop's roast plan by itself: FLOWS.md, “A new bag for one that went wrong”.

**What “money back” includes.** What the customer paid for that bag, tax included. If nothing in the box was good (lost, late, the only bag, a safety stop), the postage too. For taste, the bag only, and the reason also counts as an answer to “would you buy it again?” (`taste_answer`), so the shop sees it in its totals. The $3.00 or the points we had paid come back to us, not to the customer; points they had used go back to them.

**The tip before the refund** (3.30, App 5.40). Only one of the five answers is drawn. A tip is given once, and it never costs the refund.

| “What was off?” | The tip | After the refund we show, from their roasters | And the bag? |
| --- | --- | --- | --- |
| Too sour | Grind one or two steps finer. Water just off the boil, not below 195°F. If its best day has not come: wait for it | “Rounder”: chocolate and nutty | Keep it, or give it to someone who likes it bright |
| Too bitter | Grind one or two steps coarser. Let the water stand for a minute, about 200°F. Stop at the time of the recipe | “Less bitter”: fruity and bright | … who likes it dark |
| Too light | One gram more coffee for each 15 g. One step finer | “Fuller”: bold and dark, chocolate and nutty | … who likes it light |
| Too dark | None, because a dark roast stays dark. Straight to the refund | “Lighter”: fruity and bright | … who likes it dark |
| Tastes old | None. This is not taste: it goes on as “burnt or stale” (3.29), so it does not use up the one refund for taste | | |

If a tip does not fit how they brew (nobody can grind finer when the bag came ground), it is left out. With nothing left to say, the page goes straight to the refund.

## 3. Asking the shop (14.2, 5.57)

“They could not find my bag” and “that was not me” make a `shop_question` and set the report to `waits_for_shop`. The shop sees it on Today and in Problems. While the customer stands at the counter, the screen refreshes every few seconds.

| Answer | What happens |
| --- | --- |
| We mixed them up | New bag from the next roast, or the money back. The roastery pays |
| The bag is still here | The order goes back to ready for two more days, or we mail it for free. The customer is told (5.66) |
| It was them, I remember | A person decides, and asks the customer once more |
| No answer in 24 hours (`market.shop_answer_hours`) | The customer is believed: new bag, or the money back. A clock job writes `no_answer` |

## 4. Stopping a batch (14.3, 14.4, 10.25, 3.34)

- The roastery stops it for **quality**; a safety report stops it by itself as **safety**. Table `batch_stop`, one row for each person in `batch_stop_order`.
- Ready bags of that roast date go to zero in the same transaction, also those of a set with this coffee in it, and the coffee cannot be ordered from it. Nothing puts them back: not an order that is cancelled, and not a hand that types them in (8.3 says why). Only “This coffee is fine again” does.
- **A set is no roast.** Whoever finds mold in one cannot say which of its coffees it was. So each of them is stopped by itself (`stopBag`), also for whoever bought it alone. One of us calls, and once we know which it was, the others go back on sale (10.25). The database refuses a stop of a set (`a_set_is_no_roast`), and the page of the shop (14.3) names only coffees.
- Everybody who bought it here gets one email, and a second one the next day if they did not open it. They choose a new bag or their money. After `choose_by` whoever said nothing gets the refund: seven days after a quality stop, one day after a safety stop. Not at once, because a refund that has left cannot be called back, and some want a new bag.
- Whoever had their money or a new bag for it before has nothing to choose, and gets nothing twice. After a quality stop they hear nothing. After a safety stop they get the same warning as everybody, also when their whole order was refunded long ago, whatever somebody had pressed before: the bag may still stand in their kitchen. Whoever has not opened it gets it once more on the next day, also when the money is back by then.
- We take no commission on these orders. The roastery pays the refund or the bag, and our commission on the first bag goes back to it (`refund.fee_back_cents`, or with the new bag: FLOWS.md, “A new bag for one that went wrong”).
- Cafés come first: they pour the coffee all day. The page lists what went to whom and says “call them”. Whoever ordered here hears it from us, too: what is still in the shop is taken out of the order, and what they have comes off their invoice by itself (`WHOLESALE.md`, part 5) **(proposed)**.
- **“Just roasted”, “It is ready” and “It still waits” wait a few minutes or until the morning.** If the roast is stopped in between, and nothing else is in the order, they do not go out.
- For their own website the roastery gets the text and the list. For the counter, a sign to print.
- Bags carry the roast date, not a batch number. With several batches on one day the roastery stops the whole day, unless it knows which bags a batch went into.
- A quality stop is known to its buyers. A safety stop is public (`bought_or_unsafe` policy) and has its own page (3.36), for bags that were bought at the counter or given away. It stands at the top of the roastery's page for 30 days (`WARNING_DAYS`), and at the top of the page of the coffee.
- What is left to do stands on the page: shelf, cafés, own website, sign, what happened. The team ticks it off, each in their own name (`batch_stop_step`).
- **Nobody has pressed “All roasted”.** Until somebody does, a bag counts as one of the roast that it is planned in (`IS_OF_STOP`): it stays in the shop when that day is stopped, and its customer hears it and chooses like everybody. When it leaves before, that day stands on it (`withRoastDays`), until the shop says another one **(proposed)**. Without a day no stop would find it at home. A roast that was stopped on its planned day keeps its bags, whatever day somebody says later.
- **A tablet without a signal** can give a bag away after the stop. The bag is with them then, so they are warned once more, and it stands nowhere as one that stayed (`gaveAway`).
- Reopening is one tap and is logged. A safety stop is reopened only by one of us, and it cannot be closed before everybody has been told.
- **What people were told stays, also when the coffee is fine again** (`takeStopBack`). Whoever has not chosen still can, and silence still means the money, because the email said so. Their bag stays in the shop. After a safety stop everybody who had 5.58 hears that it was a false alarm, and the pages 3.34 and 3.36 say so **(proposed)**. Not as long as another coffee in the same set is still stopped (`isFineForThem`). A café hears it in any case, because it has put the bags aside.
- A bag of a stopped roast stays in the shop, whatever somebody presses: no “Ready”, no “Hand over” and no label for an order in which nothing else is left (`mayLeaveTheShop`). An order with other bags goes out with those.
- **What the shop reads.** A bag that has to stay is in no list of things to do: not on the packing table, not among the stickers of its roast, not among those for the shelf, not in the count before closing. The page of the roast says instead how many bags stay, and leads to the stop. If only one of two coffees was stopped, each list and the page at the counter name the other one, and say in red which one stays. The button says “Hand over the rest”, and the label of a box weighs only what is in it. The page of the order says what its customer knows about it, and what they have chosen (`ShopOrder.stop`).
- **A box that has its label already** stands in the heap for the mail, where nobody looks at it again. So the first page, the list of boxes and the page of the stop say “Do not send Dana’s box”, or with two coffees “Take the Guji out of Dana’s box”, until its label is cancelled or USPS has it (`boxesThatStay`). The same when the money went back, or when another bag goes out instead.
- Whoever printed the label after the stop has read what does not go in the box. So that bag stayed in the shop, and nobody is warned of it. With a label from before we do not know, and warn (`stayedThere` in packages/core).
- “I have one on the shelf” for a new bag means one from another roast (`lastOf`). If the only bags there are from the stopped one, the button is not there.
- The pages of its customer say the same: “This bag stays in the shop”, and one button, “Choose” (`staysInTheShop` in `packages/words`). We only know what the shop has told us, and somebody can forget to press “Hand over”. So after a safety stop the email, the notice and the pages say with it: “If you have it already, please do not drink it.” Nobody can ring for it with “I am here”, a friend with the link reads that they need not go there, and nobody pays postage for it. The question stands first on Today, on the first page of the website, in the widget and in what Siri says. If only one of two coffees was stopped, they come for the other one, and the pages at the counter name only that one. If our rule has stopped the roast and nobody has written to them yet, the page asks them to wait for our email.
- **A gift is with somebody else.** The giver reads “Please tell Min not to drink it”, in the email, on the phone and on the page. If Min has told us herself where it goes, we have her email, and she gets a letter of her own at once **(proposed)**: what it is about, to throw it away, and to call a doctor if she does not feel well. It says no price. Her page behind the older letters says it, too, until a new bag is there. If nothing was wrong after all, both hear it. If the giver typed the address, only the giver can tell her, and we say so.
- **A box can be faster than the stop.** “It stays in the shop” is what we know from the shop. If the mail then scans the box, it is on its way to somebody who was told the opposite, and who may take it for the new bag. So the first scan sends a letter at once, day or night (`left_all_the_same`) **(proposed)**. After a safety stop it is the same warning again, to a friend as well, and the letter “Delivered” begins with it. After a quality stop it says that they can keep it. Nobody is told how it tastes best, no list counts it as late, and if it comes back to the shop, it is over without a question.
- While a roast is stopped, no clock runs for a bag at the counter: no “still waiting for you”, and nobody is late. If the stop is taken back before anybody was told, and the last day has gone by meanwhile, the bag waits two more open days (`market.shop_closed_extra_days`).
- **Our side of it** (10.25). One of us can stop a roast from a report (10.6) or from here. The page counts who has opened the email, who has not and has a phone, and what each call said: customer, shop, city. A stop is closed when somebody has written down why it happened.

The law, so nobody is surprised: a roastery that is registered with the FDA as a food facility has to report a food that could seriously harm somebody within 24 hours ([21 U.S.C. 350f](https://codes.findlaw.com/us/title-21-food-and-drugs/21-usc-sect-350f/), [FDA](https://www.fda.gov/reportable-food-registry)). For a shop that sells over its own counter the city health department is the place to call. Who has to register is a question for the lawyer. We help with the message either way (14.3). Our agreement asks for product liability insurance.

## 5. When the roastery disagrees (7.13, 7.15)

“That is right” closes it (`roastery_agreed_at`). “I disagree” comes with a few words and a photo, for example of the pack list. It has until 14 days after the decision. A person reads both sides within two working days. The customer's answer does not change; only who pays can. A customer may ask once more too (3.16).

**One of us decides it once** (10.6, `settleDisagreement`). If the shop was right, it gets back exactly what the books say it paid for this report: the refund or the new bag and its label, and our commission as it was. We carry it instead (`onUsInstead`, `newBagOnUs`), and the report leaves its scorecard. Either way the shop reads our words in an email (5.82), and the line in our log holds them too.

**What the rule leaves to a person** (10.5, 10.6). Whoever decides sees what the rule would have said, who pays in each case, and what the customer and the shop wrote. A no needs a reason, and the customer reads it. Money by hand on any order (10.3) shows first who pays it, and is refused while the customer's bank has the payment (`with_the_bank`), because it would be paid twice.

## 6. Boxes the mail lost (10.27)

`carrier_claim` is made with the report. USPS wants: a search from day 7, a claim for a lost box from day 15 to day 60, for a damaged one at once and until day 60, with proof of what was in it. It pays up to $100 for each label, the postage of a lost box too, and nothing for a box it marked delivered or for coffee that only got old on the way ([USPS manual 609](https://pe.usps.com/cpim/ftp/manuals/DMM300/609.pdf), 1.4, 4.3 and 5.4). The customer never waits for this.

- **A box that is only late** gets a claim too when the customer took a new bag or the money. If the mail never scanned it, the shop still had it, and there is no claim.
- **USPS takes claims on its website, and only from a person.** So 10.27 lists what can go today and until when, with the proof ready to copy. One of us files it, types the claim number, and later what came back (`carrier_claims` in the books). A morning job says it once when a claim can go, and once more ten days before its last day.
- When one of us gives money back by hand and says that the mail should pay it (10.3), a claim is made, too.

## 7. What the pattern says (14.5)

One kind of mistake gives the title from three cases in six months on, if it is at least four of ten. Under that the title is “Nothing stands out”. Each kind has one piece of advice, and the page shows it only if the shop does not do it already.

| What went wrong | What we suggest | Where |
| --- | --- | --- |
| Wrong grind | Print the grind on the sticker | 7.21 |
| Wrong coffee, or a bag is missing | Pack from the pack list, one order at a time | 7.5 |
| Bag leaked or torn | Look at the last box of bags: is it from one delivery? | 17.1 |
| Tasted burnt, or old | Switch on the alert “a batch lost more than usual”, and weigh each batch | 18.9, 16.10 |
| Somebody else took it | Ask for the last name, or switch to the code | 8.7 |
| Door closed, or not ready | Check the hours on your page. Say ready only when it stands on the shelf | 8.7 |
| Late in the mail | Print the labels on the day of the roast | 7.19 |

## 8. The scorecard (13.3, 10.24, version 1.1)

A page promises three things: a day, a bag that is what it says, and an answer. The scorecard counts how often a shop kept them. `scoreOf`, `standingOf`, `nextStanding` and `standsAt` in `packages/core/src/quality/scorecard.ts` decide everything; `scorecardOf` reads which orders there were.

**Four numbers of the last 30 days, until yesterday evening**

| What we count | Goal | What is in it |
| --- | --- | --- |
| Ready or shipped by the promised date | 95% or more | An order counts on its promised day: the day of the pickup hour, for a bag from the shelf within the first open hour, for a box the morning after it should leave (that is when the first scan has to be there) |
| Orders the shop cancelled | 2.5% or less | “We cannot make it”, a moved roast after which the customer took the money, a stopped batch. An order the customer cancelled is in no number at all |
| Problems that were the shop's mistake | 2% or less | Reports that were approved and that the shop pays for. Not taste, not the mail, not a case where the shop disagreed and was right. “It was not ready” about an order that already counts as late does not count twice |
| First answer to a problem | 9 of 10 times within the time we give (24 hours) | Every question of 7.13 and 14.2. A question that still has time is not in it |

**So that it is fair**

- It counts from 20 orders in 30 days on (`COUNTS_FROM`). Before that the page says how many there were, and nothing follows.
- One alone never counts against a shop, however few orders it had: one late order of 20 is 5%, and that says nothing about a shop.
- A storm, or our own servers were down: one of us leaves the day out on 10.24, for a whole city, with a reason that goes into the log. From 90 days back until 7 days ahead, because a storm is in the news before it comes. The scorecards change the next night, the page at once.

**What follows**

| It says | When | What happens |
| --- | --- | --- |
| Not enough orders yet | Fewer than 20 orders | Nothing |
| In good standing | Every goal is met | Nothing |
| One month under a goal | A goal of the last 30 days is missed | One email to the owners and managers, with the number and the goal |
| Two months under a goal | The 30 days before were under a goal too | Its coffees stand behind all others in every list of coffees and of next roasts. The email says so |
| Three months under a goal | And the 30 days before those | Only people who follow the shop or have bought there see its coffees in our lists. Its own page, its code and its short address work as always. The email says so |

- Whoever stands behind stays there until all goals of the last 30 days are met, or there are too few orders to say anything. The 30 days move on every night, and without this a shop would come and go. Back again is an email too.
- **The first ten shops of a city** (`FIRST_SHOPS`): nothing happens by itself. We get a quiet alarm “Call Cedar & Sons Coffee”, with the goals it misses, and the page says “One of us calls you”.
- The directory and the map show roasteries by distance, whatever the scorecard says: where a shop is does not depend on how punctual it is.
- Only the shop and we see it. No customer reads a number or a word about it, and no other shop.
- Taste is in no number. A roaster should never have to fear a coffee that not everybody likes.

### The whole picture (10.24)

Problems of the last 30 days by kind and by shop, what they cost, and who paid. We plan with 1.5% of what is sold (`PROBLEM_PLAN_BPS`), and the page says how far off that is. A rate stands there only from 20 orders on.

## 9. What a roastery can never see

- Who did not like a coffee. It gets `app_taste_totals`, and only from five answers on. The history of an order leaves out such a report, and the money of the same moment, because the two together would name whoever it was.
- Anything about a customer's card or refund.
- An email address or a street, except on a label it prints.

## 10. Promises on the pages, and who keeps them

| Promise | Where | Kept by |
| --- | --- | --- |
| Solved right away | 3.13 | The rule, without a person |
| An answer in 4 working hours | 3.26, 11.2 | The product owner. **Open:** who answers on weekdays between 9 and 5 |
| Safety: a call the same day | 3.31 | The phone alarm, day and night |
| “We ask Blue Door right now” | 3.32 | The shop's screen, sound on (9.4) |
| Second look in 2 working days | 3.16 | The product owner |
