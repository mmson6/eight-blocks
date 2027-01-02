# Flows: what can happen, and what must happen then

Written 2026-12-24. The product owner still has to confirm the rules marked **(proposed)**. The table of allowed steps lives in code, `packages/core/src/orders/transitions.ts`, and is the truth. This file explains it. Numbers like 3.15 are pages of the website design; app screens are named as such.

## 1. The life of one order

A payment (checkout) holds one or more orders. Each order belongs to one roastery and lives by itself: its own dates, refund and payout.

```
at checkout, before the money:   draft (the roastery does not see it, no number counts it)
pickup:    placed → scheduled → roasted → ready → fulfilled
shipping:  placed → scheduled → roasted → shipped → fulfilled
a bag that is already roasted:   placed → ready (or shipped)
nobody came for 7 days:          ready → expired (the roastery is paid)
  within 7 more days:            expired → fulfilled (they came after all), or mailed once: → shipped → fulfilled
the box came back:               shipped → roasted → sent again, or ready for pickup
money back before roasting:      cancelled
all the money back later:        refunded
money back for one of two bags:  the order goes on
a new bag for one that went wrong: an order of its own, the same steps, nothing to pay
```

| Step | Who | When | Money and points | Message (website page) | Website | App |
| --- | --- | --- | --- | --- | --- | --- |
| `pay` | The clock (Stripe) | Stripe says that the money is there | The ledger is written. Ready bags, room in the roast and used points are taken | 5.2 “Receipt” | 2.7 | 4.21, 4.22 |
| `change` | Customer, us | Before the order-by time. A bag that is ready now: until the shop has set it aside | Nothing, unless pickup becomes shipping (postage is charged) or back (postage returns) | 5.45 “Order changed” | 3.18 | 5.30 |
| `cancel` | Customer, us | Before the order-by time. A bag that is ready now: until the shop has set it aside **(proposed)** | Full refund at once. Points used come back. The $3.00 can be used again. We lose the card fee | 5.16 “Order cancelled” | 3.9 | 5.19, 5.20 |
| `close_roast` | The clock | At the order-by time | Nothing | 5.35 “Before a roast” to the roastery | 7.1, 7.3 |  |
| `roast` | Roastery | “All roasted”, or only some coffees, once orders for it are closed (`canBeRoasted`) **(proposed)**. Whoever wants to begin before closes them first (7.30) | Nothing | 5.3 “Just roasted” | 7.5, 7.17, 3.40 | 5.5 |
| `undo_roast` | Roastery | 10 minutes after “All roasted” | Nothing. The message waits those 10 minutes, so nobody hears a mistake | none | 7.5 |  |
| `move_roast` | Roastery, us | Before roasting | Nothing. The customer may take a refund instead. No answer means yes, once. When it moves again, no answer means the money back | 5.38 “Roast moved” | 3.19 | 5.31 |
| `cannot_make` | Roastery, us | Before roasting | The shop says why, and the customer reads it (`order_choice.shop_says`). Customer chooses: next roast, similar coffee (we pay a difference), refund. No answer by the set time means refund | 5.17 “The roaster cannot make it” | 7.9, 3.15 | 5.22 |
| `from_shelf` | Roastery, us | Only a new bag for one that went wrong, before its roast. The shop has a good one on the shelf, and not from a roast that was stopped | Nothing. It goes out today instead of waiting for the roast | none, the next one is 5.4 “Ready for pickup” or 5.7 “Shipped” | 7.13 |  |
| `mark_ready` | Roastery | Pickup, after roasting. A bag that is ready now skips the roast: the shop sets it aside | Nothing. The 7 days start | 5.4 “Ready for pickup” | 7.1, 3.2 | 5.6 |
| `extend_hold` | Customer, us | The shop was closed during its own hours, or the bag was not ready | 2 more days on which the shop is open (`holdLonger`), or free shipping, paid by the roastery. Or all the money back (`refund`) | 5.4 “Ready for pickup” again | 3.21 | 5.33 |
| `hand_over` | Roastery | Pickup, when the name matches. Also if nobody pressed “Ready” before, and up to 7 days after the hold ended | The roastery’s money is released to its next payout, once. Points arrive 10 minutes later, when nobody can undo it anymore | 5.5 “Picked up, not you?” | 7.10, 7.18, 3.41 | 5.14 |
| `undo_hand_over` | Roastery | 10 minutes after handing over | The release is taken back | 5.4 “Ready for pickup” again, with the words “That was a wrong tap” | 7.18 |  |
| `found_again` | Us | "That was not me", and then the shop finds the bag on its shelf (14.2) | The release is taken back. 7 days start again | 5.66 “Your bag was found” | 3.35 | 5.27 |
| `replace` | Us | Every bag of an order is settled, and nothing of it is on its way. They come again in a new one: its roast was stopped, the box came back damaged, or somebody had it in their hands before the shop pressed “Hand over”. Or they did not like it and have the money | The new bag is an order of its own. This one is over, and the shop is paid for it | 5.22 “Problem sorted” | 3.34 | 5.42 |
| `expire_hold` | The clock | After closing time on the last day (`holdUntil`): the 7th after it was ready, or the next one on which the shop is open. Not while something is open about it (`lastWord`): a question to the customer or to the shop, a report without an answer, a stopped roast. If that had its answer on the last day or later, the bag waits two more open days | No refund. The roastery is paid. For 7 more days the bag waits: come by, or have it shipped once for the postage. Then it belongs to the shop | 5.36 “Last day for pickup” on the last day, then 5.78 “To the roastery: nobody came for a bag” to the roastery | 3.42 | 5.12, 5.13 |
| `ship_instead` | Customer, us | Until it is picked up, and once within 7 days after the hold | Customer pays the postage: a second, small payment (`postage_payment`). A bag that is on the shelf already is `roasted` again and waits for its box, so nobody reads “Come by” about it | 5.45 “Order changed” with the postage. 5.12 “To the roastery: new order” to the roastery: a pickup is shipped after all | 3.10, 3.39, 3.42 | 5.11 |
| `scan` | The clock (USPS) | First scan of the box, whatever was pressed before | The roastery’s money is released. Postage goes to the carrier | 5.7 “Shipped” | 3.3 | 5.15 |
| `return_to_roastery` | The clock (USPS) | Address wrong, or a USPS mistake | Nothing yet. The customer chooses one of the next two | 5.48 “The box came back” | 3.20, 7.20 | 5.32 |
| `send_again` | Customer, us | The box is back at the shop | Wrong address: customer pays new postage. USPS mistake: we pay, or the customer takes the money back (`refund`) | 5.7 “Shipped”, when it leaves | 3.20, 7.20 | 5.32 |
| `pickup_instead` | Customer, us, the clock | The box is back at the shop. Also by itself, two days after it is back, if nobody answers | Nothing. The postage was used | 5.4 “Ready for pickup”, when the shop has set it aside. Then the 7 days start | 3.20, 7.20 | 5.32 |
| `deliver` | The clock (USPS) | Delivered | Points arrive | 5.46 “Delivered” | 3.4 | 5.17 |
| `refund` | Us | Any time after payment, the whole order | See “Who pays” below. Points for that bag are taken back, points used come back | 5.8 “Refund” | 10.4, 3.22 | 5.34 |
| `refund_part` | Us | One of several bags | The rest of the order goes on as before. Points for that bag are taken back | 5.8 “Refund” | 10.4, 3.25 | 5.37 |

Rules for building it:

1. Screens show the buttons in `allowedActions`. No screen works out a rule by itself.
2. A step, its ledger entries and its message are written in one database transaction. The message goes to `outbox`; the worker sends it.
3. The same tap twice gives the same answer once. Every call that changes money carries an idempotency key. When the answer got lost, the next press carries the same key again, so it gets that answer and nothing happens twice.
4. A roastery's tap made without a signal carries the time of the tap. If the order changed since, the server refuses and the screen says what happened.
5. The clock steps are jobs that can run late or twice without harm: each asks “is this order still in that state?” first. All of them, and every message with its trigger, are in `JOBS_AND_MESSAGES.md`.
6. The money of an order is released once, whatever happens later: a bag that is handed over on day 9, or mailed on day 10, was already paid on day 7.
7. What is left in an order and comes from a stopped roast never leaves the shop: no “Ready”, no “Hand over”, no label (`mayLeaveTheShop`). Its owner chooses on 3.34 instead. If only one of two coffees was stopped, they come for the other one, and the order goes home without the stopped one.
8. Two people press in the same second: the customer cancels, the shop sets the bag aside. The database takes the first and refuses the second (`order_step_is_possible`). The API answers with the new status, and the screen says what happened.

### When the shop forgets to press

A page must not say “Ready on Wednesday, 10:00 am” when nobody knows whether it is. `overdue` in `packages/core/src/orders/overdue.ts` answers for every open order **(proposed)**:

| When | What happens | Pages |
| --- | --- | --- |
| 6:00 pm on the roast day, no “All roasted” | We ask the shop. Three buttons in the email: all roasted, only some, not today. The customer hears nothing yet. From midnight on their page says “It is not ready yet”, because “Roasts Tuesday” is not true anymore | 5.79, 7.5, 7.17, 8.19 |
| The promised hour is over, no “Ready”. For a box: the morning after the day it should have left, no first scan | We ask the shop again. The customer’s page says “It is not ready yet”, so nobody drives there for nothing. We see it on our overview | 3.43, 10.1 |
| 24 hours later (`market.shop_answer_hours`) | The customer chooses: wait, or all the money back. The roastery gets nothing for that order, and it counts as cancelled by the roastery | 5.38 “Roast moved”, with these two choices |

The customer may still get the bag at the counter at any time: “Hand over” works without “Ready” before it.

**A box on its way back can get lost, too.** Fourteen days after the mail had said that it goes back, it counts as lost **(proposed)** (`LOST_GOING_BACK_DAYS`): the customer chooses again, money, a new bag, or a few more days, and postage for the second way goes back at once. A new bag goes where they wanted the first one to go, and not to the address that USPS could not find (`wayOfNewBag`). If the box is there after all, we ask what now, as if it had just come. The same if the mail brings a box back and has never said so.

**A box that came back makes nobody late.** Its roast was days ago, and the shop has done its part. So while its customer chooses, nobody is asked “Did it leave?”, and nobody gets their money back for a delay. When it waits at the shop after all, it gets a new hour: the first open one, as a bag from the shelf (`shelfPromise`). When it goes out again, its days count from that evening.

**A box says how late it is.** The mail often says nothing for days. Then the page does not repeat a day that is over: “It should have been here on Friday”, then “3 days late” (`lateBox` in `packages/words`). It is late in the lists, in the widget and in what Siri says, too.

**A box that the shop gives away late.** By 10 am on the day after it was to leave, USPS should have scanned it. From then on no page and no letter says the days that we had named, because nobody knows the new ones (`stillArrives`). When it leaves at last, the letter “On its way” says the new day: the one that USPS names, or ours, counted from the day on which it left. And it says who was late, the shop or USPS (`leftLate`). There is one letter for that, not a second one a minute later.

### When the customer chooses

Six things can happen after paying that the customer decides. `CHOICES` in `packages/core/src/orders/choices.ts` holds what is offered and what no answer means. The database keeps the same six in `order_choice.kind`, and a test compares the two.

| What happened | We offer | No answer means | Pages |
| --- | --- | --- | --- |
| The roast moved | The new day, or a refund | The new day. **The second time, or for a wait of more than 30 days: a refund** | 3.19 |
| It cannot be made | Next roast, a similar coffee, or a refund | A refund | 3.15 |
| The box came back | Sent again, or picked up. If it was a USPS mistake, also a refund. A shop without a counter: sent again, or the money, without the postage if the address was wrong **(proposed)** (`returnOptions`) | It waits at the shop. Without a counter the money goes back | 3.20 |
| The shop was closed, or the bag was not ready when we had said so | Another day, sent for free, or a refund | Two more days | 3.21 |
| The shop did not press “Ready” for a day | Wait, or a refund | Wait. Asked once more after 4 days, then a refund **(proposed)** | 3.43, 3.19 |
| The box is three days late | A refund, a new bag, or wait | Wait. Asked once more after 4 days, then a refund **(proposed)** | 3.37 |

**Saying nothing is a “yes” only once** (`whenSilent`). When the day moves again, the bag is late again or the door is closed again, no answer means that the money goes back. For a shop that needs longer than it said, this is the law for orders by internet ([16 CFR 435.2](https://www.law.cornell.edu/cfr/text/16/435.2), [FTC](https://www.ftc.gov/business-guidance/resources/business-guide-ftcs-mail-internet-or-telephone-order-merchandise-rule)): a first delay of up to 30 days may go on without an answer, a second one never. The customer has until the evening of the old day, and at least 24 hours. The database refuses a second question whose silence is a “yes” (`silence_is_yes_only_once`). “Move a whole roast” (8.19) tells the owner how many of the orders were moved before. Each question and its answer stay with the order, because we have to be able to show them.

While somebody chooses what they want instead of a bag, that bag is in no roast, and the rest of the order goes on ([0044](decisions/0044-a-bag-that-nobody-can-make.md)). The page names the coffee that it is about.

A similar coffee keeps the payment as it was. If it costs more, we pay the difference (`discount_cents`). If it costs less, the customer gets the difference back.

**Why, in the words of both sides.** The shop taps a reason, and the customer reads a sentence. Never a reason that nobody gave. With “Something else” a field opens, and the customer reads exactly what stands in it (`order_choice.shop_says`, 280 letters).

| The shop taps (7.9, 8.19) | The customer reads (3.15, 3.19, App 5.22, 5.31) |
| --- | --- |
| The roaster needs a repair | Their roaster is being repaired. |
| The green coffee did not arrive in time | The green coffee did not arrive in time. |
| This batch did not turn out well | This batch did not turn out the way it should. |
| We are ill | Somebody in the shop is ill. |
| Something else | Their own words |

### A new bag for one that went wrong

Fourteen of the 23 reports, and every stopped roast, can end with a new bag. It is **an order of its own**: the same payment, the next letter (EB-1042-C), and nothing to pay. So it is on the roast plan, the pack list, the stickers and the labels without a rule of its own, we ask when nobody presses “Ready”, and the customer follows it like any order. The code is `packages/core/src/problems/new-bag.ts`, the columns are `orders.replaces_order_id` and its neighbors.

| Question | Rule |
| --- | --- |
| Who can start it? | The customer, when a report or a late box ends with it. Everybody in a stopped roast. The shop, when a box came back and the bags in it are damaged (7.20): its tap writes the report `damaged_box`, and the letter says what happened, because the customer has told us nothing |
| From which roast? | The next one that still takes orders, also when it is full: the bag limit is for new customers (`roastForNewBag`). If the shop has a good one on the shelf, it says so on 7.13, and it goes out the same day (`from_shelf`) |
| No roast of it within 14 days, or the coffee is gone | We offer only the money |
| The shop has given up the way in which it went out: the counter, or its boxes | The same. Nobody can fetch it, or nobody packs it |
| The mail brought the first one back because the address was wrong, and nobody has named another one | The same **(proposed)**. The mail would not find their door a second time |
| Who carries it? | The shop's mistake: the shop pays beans, bag and label, and our commission on the first bag goes back to it. Not its mistake: we buy the second bag from it, at its full price, without commission or card fee, and pay the label **(proposed)** (`newBagMoney`). If the shop disagreed and was right (7.15), `new_bag_on` changes and the next payout makes up for it |
| The customer wants the money after all | “Cancel” until the order-by time. The money comes back from the first order, because it was paid there (`refund.new_bag_id` says for which bag). The postage comes back once no bag of all of them is left |
| It cannot be made, or it is late too | The same choices as for any order. “Refund” again means the first order |
| Something is wrong with it too | A person looks, also under $25 (`secondTime`). A third bag would point at the first order as well. The first sale is undone if both bags were the shop's mistake, and the commission that had come back with the new bag goes, too. If the mail lost a good new bag, the shop keeps what it has got **(proposed)** |
| Something else is wrong with the first order, too | **A bag is settled once**: whoever has got money or another bag for it gets nothing more for it, whatever happens to the order it was in (`openBags`, `whatIsLeft`). The box with the other coffee is lost: the money for the other coffee only. The same bag is reported for something else: a person looks |
| It never leaves the shop, or gets lost, and the money goes back | Then it is over like any order, and nobody is told that a bag waits for them |
| The first box was only late, and they took a new bag | Nobody waits for it anymore: no “late”, no second question, no second bag. It moves to the older orders. If it comes after all, 5.46 says so, and they can keep it. If it comes back to the shop, it belongs to nobody and stands in that list |
| The mail had the first box before the shop could keep it | A label was printed, and then the roast was stopped. The first scan tells us. They get a letter at once: “The first box comes all the same”, or once more “Please do not drink it” (`left_all_the_same`). The pages say it until the box is there, so nobody takes it for the new one |
| What about the first bag? | Wrong, torn or too light: keep it. Unsafe: close it and throw it away. Lost and found again: keep it. Stopped before they had it: it stays in the shop, and the letter says so |
| The first bag never left the shop | Its order is over all the same, and it says so (`neverLeft`): nowhere “Picked up”, nobody hands it over or takes a hand-over back, the card on the lock screen goes, and the link of a friend ends. The bag stands in the list of those that belong to nobody. Both orders have the same four numbers, so a picture of the first one finds the new bag |
| Does it count? | Not as an order, a sale to a customer, a first order, points, or a line on the state's form. In the shop's week its beans count, and what the shop gets for it (`app_order_amounts`, `new_bag`) |
| The new bag does not come either | Cancelled, paid back or stopped: then the first order says that the money went back, and promises no bag anymore (`NEW_BAG_STATE`). If another one follows, that one counts |
| Pressed twice? | One report makes one new bag (`orders_new_bag_for_report_idx`) |

## 2. Paying

1. **Bag** (2.1): checked on the server each time it opens. A bag never holds stock.
2. **Checkout** (2.3): draft orders (`orders.status = 'draft'`), address check, tax (`orderTax`), discount, points. A key is made here and stays for this checkout.
3. **Pay**: the server checks again: price, stock, order-by time, room in the roast, discount. A difference stops here, and nothing is charged (2.5, 2.6, 1.23). The $3.00 is written down now (`promo_redemption`), before the card is charged, so two open windows cannot both get it. Who changes the bag and starts again closes the first checkout and gets the $3.00 back for the second. A card that is refused gives the $3.00 and the points back at once, and the next press takes them again **(proposed)**. If the bank had asked a question, its payment is ended first, because the browser could still pay it. A checkout that nobody finishes is closed after 30 minutes.
4. **Stripe**: a decline (2.4) or a bank question (2.11) keeps the bag as it was. **From the press on “Pay” until the bank has answered, what is in the checkout stands still** (`checkout.paying_since`): nothing is worked out anew under a payment that runs. A second press in that time, from another window, says “We are checking your payment” (2.12). If a bank's question is still open somewhere, the next press ends that payment first. One checkout has one payment at Stripe, however many windows press at once.
5. **Paid** is only what Stripe says. It can send the same event twice and in another order, and tries for up to three days ([Stripe](https://docs.stripe.com/webhooks)). So an event never carries an answer: each one only makes us ask Stripe how the payment stands now, and what was done already is not done again. The browser may close or lose its signal (2.12); the page asks `GET /checkouts/{id}` until it knows. We ask, too, one minute after a press without an answer. Not paid: the page says so, and the bag is still there.
6. In one transaction: orders become `placed` and get their `placed_at`, ready bags leave the shelf count, room in the roast is taken (the roast is locked while we count, so two people cannot both get the last place), points used are taken, the ledger is written, the receipt goes to the outbox.
7. If the last bag was sold between step 3 and 6, the customer gets the “cannot make it” choice (3.15), never a silent refund.
8. Nobody pays: the drafts stay drafts. No roastery ever saw them, and a clock job deletes them after 30 days.
9. **The email was typed wrong.** “Not right? Correct it” stands under the thank-you of a guest (2.7, App 4.22) **(proposed: for 30 minutes, in the same browser)**. The receipt goes out again, and the first link stops working. An email that comes back is noted on the order (7.8, 10.3). Whoever got the receipt of somebody else presses “Tell us” under it. In both cases nothing remembers the wrong address: not the order, not the conversation about it, not the shop, and not the first-order discount, which its real owner can still have. The order goes on, and without an address our answers stand on its page.

**What postage costs, and when a box comes.** Before somebody types an address, a page shows the price and the days to the middle of the market (`shipping_estimate`). With the address we ask for the exact price, and the customer pays the lower of the two **(proposed)** (`postageFor`). So nothing goes up on the last page. Days are days on which mail is delivered: not Sundays, not holidays (`arrival`). “Three days late” counts from the last day we had promised.

**Postage paid later.** Some choices cost postage after the order was paid: a pickup is shipped after all, a box goes out again. That is a payment of its own (`postage_payment`), because the first one is closed. Nothing happens to the order before Stripe says that it is paid. We carry its card fee of about 46¢ **(proposed)**. If a box becomes a pickup in time, only the postage goes back (`postageBackFor`, reason `became_pickup`).

**A label that nobody used** (`giveLabelBack`). “Cancel this label” (7.12) gives its price back to whoever paid it, to the cent, so the postage of the customer pays for the next label, too. It goes back by itself when the coffee is not roasted yet and no box goes anymore, or none to this address: the roast had moved after the label was printed, and now somebody picks it up, types another address, or calls it off. Once it is roasted the box may lie in a mailbox without a scan, so only the shop can say it. After 21 days without a scan it goes back by itself, if the order is over **(proposed)**: USPS gives money back for a label until day 30. If the mail then sees that label all the same, it counts again, and one that was printed instead goes back. If the other box is on its way already, two boxes went: the order follows that one, the first label stays paid, and the history says so (`second_box`).

**Who cannot order.** Step 3 also asks whether the shop takes orders (`roastery.takes_orders`) and whether we stopped the account (`account_stop`, by user and by email, 10.20). A stopped account reads “We cannot take an order from this account. Write to us.” What it already paid goes on.

**A test order** (`orders.is_test`, 7.2 and 7.22). The owner goes through the checkout like a customer. The button says “Place the test order, no charge”, and Stripe is not asked. Both sides can walk every step at once, without waiting for the roast day. The database refuses everything that has to do with money for it: transfer, refund, points, ledger entry, report (`not_for_a_test_order`). A shop that only sends boxes prints its label, too, so that it knows whether the printer and the paper are right. This label says “Test”, costs nothing, and no carrier ever hears of it (`only_a_test_label`). It is in no roast plan and in no number, and it is not a “first order”. Emails go to the owner only, each with “Test:” in front of its subject. No page and no letter says “Paid” about it. A clock job deletes it after a day.

## 3. Points (version 1.1)

| Moment | What happens |
| --- | --- |
| “Pay” is pressed | Points that are used belong to this payment from now on (`checkout.points_held`), so a second window cannot spend them too. When nothing was paid in the end, they are free again |
| Paid | Points used are taken. New points show as “on the way”, with the number that stood on the page (`orders.points_earned`) |
| Picked up or delivered | New points arrive **(proposed: only now, not when paying)**: 1 for each $1 of coffee. None on a roastery's own customers (0% orders). Ten minutes later, because “Hand over” can be taken back that long |
| Refund | The points of that bag are taken back, used points return. The balance may go below zero, and then the next points fill it **(proposed)** |
| 12 months without buying | They end. We write 30 days before (5.52) |
| Somebody without an account | The points wait at the order. They are theirs when they make an account with the same email |
| The account goes | The points go too. They are worth nothing outside, and nobody can cash them in |

What a point is worth is ours to pay, so the shop always gets its list price. All points that are out there stand in the books as a debt (`points_liability`), counted again every night. Points by hand (10.20) need a reason, and nobody can lose more than they have.

## 4. Who pays when money goes back

| Reason | Who pays |
| --- | --- |
| Cancelled in time | Nobody. We lose the card fee |
| Roastery cannot make it, or its own mistake: wrong coffee or grind, a missing, light or torn bag, an old date | Roastery, from its next payout |
| Two people say the same about one roast, or a batch is stopped | Roastery **(proposed)** |
| One bag that tasted burnt or stale | We do **(proposed)** |
| Shop closed during its own hours, or the bag not ready | Roastery: the postage, or the whole refund **(proposed)** |
| Taste, once for each customer, one bag | We do **(proposed)** |
| Box lost, late or crushed | We do, and we claim it from USPS **(proposed)** |
| “Delivered”, but not there, or sent back by mistake | We do. USPS pays only for lost and damaged boxes **(proposed)** |
| Address typed wrong | Customer: new postage **(proposed)** |
| Not picked up in 7 days | No refund **(proposed)** |
| The shop never pressed “Ready” and did not answer for a day | Roastery: it gets nothing for that order **(proposed)** |
| The box is late because the shop gave it to USPS late, and USPS is in time with it since then (`isShopsDelay`) | Roastery **(proposed)** |
| A similar coffee that costs more, because theirs could not be made | We pay the difference, like a discount |
| A new bag instead of the money | The same party as for the money. If it is us, the shop gets its full price for the new bag **(proposed)** |
| Bank dispute | We answer with the pickup or delivery record. How strong it is says `proofOf`: strong with a code or the carrier's word, fair by name if the customer was told and said nothing, else weak. What each way costs says `disputeCosts`: for a $19 order an answer pays off if at least 4 of 10 like it are won, for a bigger one earlier. There is one answer, and no answer by the bank's date means that we lose ([Stripe](https://docs.stripe.com/disputes/responding)). **As long as a payment lies at a bank, and when it was lost, nothing else gives it back**: a report goes to a person, the clock offers nothing, and a button says why (`isWithTheBank`) **(proposed)**. If we lose, the party at fault pays, and one of us says who that is. With that it is money back like any other, except that we send nothing (`refund.status` `by_their_bank`): the order, the numbers of the shop and its tax sheet know it. What nobody has in their hands yet is over, postage that was paid later goes back from us, and a shop is not paid for what it has not begun to make (`endAtTheBank`) **(proposed)**. Was it only about the postage, the coffee goes on. The fees are ours: $15 for each dispute, and $15 more for answering, which come back when we win ([Stripe](https://support.stripe.com/questions/june-2025-pricing-updates-for-disputes)) |

**What money back includes** (`refundFor` in `packages/core/src/pricing/refund.ts`). What the customer paid for that bag, tax included. The postage too when nothing in the box was good. Our $3.00 and points in it come back to us. When it was the shop's mistake, the shop gives back what it had got for the bag, not the price on the shelf: our commission goes back to it, and we carry the card fee, which Stripe keeps (`feesBackFor`: a $22.00 bag costs it $16.95). Several refunds of one order always add up to what was paid. The database refuses a refund that is bigger than what is left (`refund_within_payment`).

**When a refund does not arrive.** A card can be closed. Stripe then sends the money back to us, sometimes after weeks (event `refund.failed`, up to 30 days, [Stripe](https://docs.stripe.com/refunds)). We hear it by alarm, it stands at the top of 10.1, and the customer gets an email that asks how they want it. One of us pays it by hand, by check for example, and writes on the page of the payment (10.3) how (`refundOtherWay`). The customer reads that in an email and at the order. Until then the money stands on `owed_to_customers`, and then it leaves `our_bank`. **What came back counts as given:** a later refund of the same order never holds it once more, and for the shop the sale stays undone.

**When a roastery owes us more than it earned.** A payout is never below zero. What is left is taken from the next one, and the statement says so (9.2).

**When a shop leaves** (9.6, 10.8) **(proposed)**. New orders end on the day it named, and paid ones are finished. Its last payout waits two weeks longer than usual, because until then a customer can report a mistake (`market.report_days`). Sales tax that was set aside goes out as always. What comes later, such as a lost bank dispute or a stopped roast, is a bill to the shop, due in 14 days. If nobody pays it, we carry it (`dispute_costs`). The night after its last day whoever waits for it hears it: each regular order ends (“does not sell here anymore”, with the money that was set aside), and each business reads that its account is closed. From the notice on nobody begins a new regular order there. The page of one that goes on names the last day and plans nothing after it, and the letter before the last charge says that it is the last one. The shop is done, and gets its last email, once every order is out, every invoice of ours to a business is paid, and its money has gone (`finishLeaving`).

**Money that nobody takes.** A shop never connects a bank, or a refund finds no card and no answer. The money is not ours. It stays on `roastery_payable` or `owed_to_customers`, we write after 30, 60 and 90 days, and then call. After three years it goes to the state of Illinois, which keeps it for the owner ([765 ILCS 1026/15-201](https://ilga.gov/legislation/ilcs/documents/076510260K15-201.htm)). The accountant confirms when and how.

**In the books.** `refund.undoes_sale` says which of two things happened: the sale is undone (cancelled in time, or the roastery's mistake), or the roastery keeps its money and we pay. Only the first kind lowers its sales and its sales tax (`app_order_refunds`).

A report with a missing photo, or without an answer to our question, is closed after 7 days. It can be sent again until the 14 days are over **(proposed)**.

A report over $25, or a third one in 90 days, waits for a person before money moves **(proposed)**. All 23 kinds, with what happens first, are in `PROBLEMS.md` and in `packages/core/src/problems/handling.ts`.

### How a report stands

`packages/core/src/problems/report-now.ts` says it, in three ways: for whoever told us (`reportNow`), for the shop (`reportAtShop`), and for us (`reportForUs`). Nobody tells a customer that the shop does not agree, and a shop hears nothing of a tip or of a missing photo.

| It is | When | The customer | The shop |
| --- | --- | --- | --- |
| `tries_tip` | Taste: they try a tip first | “Did our tip help?” on the order **(proposed)** | Nothing |
| `needs_photo` | We cannot decide without one | “We still need a photo” | Nothing |
| `asks_shop` | Only the shop can know it | Until when it has to answer | The question |
| `with_us` | One of us reads it, or reads it again | By when we answer | “We look at it” |
| `we_call` | Somebody could get hurt | “We call you today” | “We look at it”. If the money went back already, it can disagree from then on **(proposed)** |
| `they_choose` | The door was closed or nothing was ready, and they have not chosen | The page of the order asks them | “The customer chooses”. Until then it has nothing to agree to **(proposed)** |
| `solved` | They have a new bag, the money, or (`nothing`) an answer, a box or more days | What comes. Without money: “Sorted” | What it costs |
| `said_no` | We refund nothing | They can ask once more | Nothing to pay |
| `closed` | It turned up, nothing was wrong, or nobody went on with it | “This one is closed” | Nothing to pay, and nothing to agree to **(proposed)** |
| `disagreed`, `settled` | The shop did not agree, and then one of us has read both sides. While we still call the customer, or read it a second time, that comes first: who pays is settled after it | As before | “A person reads both sides”, from the minute in which it disagreed, and then who was right |

“It turned up” closes every report that is not decided, also while we read it a second time **(proposed)**.

### Where the money is

- **A refund** (`refundNow`): we are sending it, the bank has it until the day on the statement, that day is over, it came back because the card is closed, one of us has paid it another way, or their own bank gave it to them and we have sent nothing. As long as we have not sent it, no page says that it went back **(proposed)**. Only the first three go to the card (`goesToCard`), and only they are added up as “on its way back”.
- **A payout** has one word, and “came back” carries what the bank said.
- **A payment at the bank** (`disputeNow`): it waits for us, we have answered, the bank decides, won, lost, or accepted. Once one of us has answered, no list asks for it anymore **(proposed)**. If our answer does not get to Stripe, the alarm “A message is stuck” rings.

### When somebody writes to us

`talkNow` says how a conversation stands, for the page of an order, for “Write to us” without one, and for our own list (10.21).

About an order there can be two conversations. **With us:** the shop never reads it, because it may be about the shop. **With the shop:** it begins when the shop writes, the shop reads the answers, and so do we. Each has its own page, which says who reads it.

| It is | When | What the page says |
| --- | --- | --- |
| `open` | They wrote last, and wait for us. Also if it had been solved, or if they have said “Not yet” **(proposed)** | By when a person answers. Once that hour is over: that it takes longer **(proposed)** |
| `answered` | We have answered, or the shop has | The app: “That helped” and “Not yet” |
| `solved` | What it was about is solved (the shop found the bag), and nobody has said yet how it was. Also if they had said “Not yet” before the shop found it, or “Yes” before we wrote once more **(proposed)** | “Was everything all right in the end?” |
| `all_right` | They said yes | “Thank you. Good to know.” |
| `closed` | One of us pressed “Send, and it is settled”. Then nobody is asked how it was **(proposed)** | Nothing. In the apps our last answer stays for a week **(proposed)** |

What somebody writes after `all_right` or `closed` starts a new conversation, except right under the old one in the app (8.38): there it goes on. “Yes” from the letter a week later counts in every one that is not `open` **(proposed)**: while somebody waits for us, a “Yes” would take the question off our list.

## 5. Settings, not code

Columns of `market`, so changing one is not a release: `pickup_hold_days` 7, `shop_closed_extra_days` 2, `report_days` 14, `ready_sale_days` 7, `parcel_late_days` 3, `auto_approve_cents` 2500, `nearby_miles` 40, `support_answer_hours` 4, `shop_answer_hours` 24, `person_from_reports` 3, `batch_from_reports` 2, `claim_owner_days` 3, `claim_protected_days` 7, `bank_days` 14, `partner_places` 10, `partner_months` 6, `notice_from_hour` 7 and `notice_until_hour` 21, and for businesses `wholesale_first_bps` 1000, `wholesale_later_bps` 500 and `wholesale_first_months` 12. One of us changes them on 10.16, city by city. Cities in one time zone share the hours of their notices. Fees, discounts and points have their own tables with a start date. A few numbers are in code on purpose. A screen, a job and a message all depend on the 10 undo minutes, and on the 7 days in which a bag nobody came for still waits. The law gives the 30 days for a silent delay and the 10 days for the yearly question. We promise the 30 days before a higher fee in the agreement.

**The shop closes while bags wait** (8.10). Days off, new hours or a new address: whoever has a bag there gets one email, and the hold gets as many days longer as the shop is closed.

**How long a bag waits** (`packages/core/src/orders/hold.ts`). Seven days, days off not counted, and the last one is a day on which the shop is open. Some roasteries open only on Saturdays: there everybody has two chances to come. Pickup never starts on a closed day either, so 8.18 offers only days with hours, and a single day that is closed later on moves it (situation 117).

## 6. When somebody else's service does not answer

We lean on a dozen services of other companies. One of them being silent must not take more with it than it has to. Three rules **(proposed)**:

1. While a person waits, we wait 5 seconds, for a payment 30. Then the page says what is done and what is not. It never says that something is done before the other side has confirmed it.
2. No call to the outside runs inside a database transaction. Our row comes first and says what we want (`refund` waiting, `shipment` buying, `payout` planned, `outbox`), then we ask, then the row gets the answer. If something breaks in between, we find the row and ask again with the same key.
3. What a shop cannot help does not count against it.

| Silent | What people see | What goes on without it | What we do |
| --- | --- | --- | --- |
| Stripe, while somebody pays | “We are checking your payment”, and then “The payment did not go through. You have not been charged. Your bag is still here.” (2.12). Whoever has closed the page by then reads it in an email | Everything that is paid: roasting, pickup, boxes | Alarm. The switch “Take card payments” (10.22) |
| Stripe, for refunds and payouts | “We are sending it” in place of the day (3.22). The shop reads “Planned for Friday” (9.1) | What we decided stands | We try for a day. No payout by Friday, 5:00 pm: we write to the shops (`payout_late`) |
| Labels | “Labels do not work right now. We keep trying, and email you when they are there.” (7.19) | Packing, pickup | We try five times in 15 hours, then an alarm. A label is bought once, also when the answer got lost. The team gets the email, and a customer whose box leaves a day later the new day (5.47) |
| The address check | Nothing. The address is taken as it was typed | Paying | Checked ten minutes later, and again until the service answers (`lookLater`). If something is wrong with it, the customer gets the question of 2.10 by email, as long as nothing has left. An address that a friend typed is asked of the friend |
| News about a box | The last news with its time: “Arrived in Chicago on Sat, Apr 17, 6:18 am.” | Everything | A box that was silent for a day is asked about, once a day. If nobody has answered for two days, no box counts as late |
| Email | Signing in: “One of our partners does not answer right now. Please try again in a minute.” Google, Apple and a passkey stand beside it (4.1) | Every order page says what the email would say | Five tries in 15 hours, then an alarm |
| Notices on the phone | Nothing | Every message about an order also comes by email | Nothing |
| Phone calls with a claim code | “Nobody picked up? Call again” and “Prove it another way” (6.16) | The other ways (6.17) | We try again. A phone that rings twice says the same six numbers |
| Sign-in with Google or Apple | The button says so | The code by email | Nothing |
| The map, the search for places | The list in place of the map (1.8) | “Near”: neighborhoods and ZIP codes are in our own table | Nothing |
| Pictures | The name of the coffee on a plain bag. After a failed upload the words are still there | Ordering | Nothing |
| Reading a photo: a bag, a receipt, a license | Empty fields, to be typed (8.12, 17.3) | Everything | Nothing |
| A shop's own store | Nothing changes. After three nights 8.20 says so | Everything | Nothing |
| Our own servers | 11.6, App 10.3. The shop hands over by name, and its taps wait (7.18) | Pickup | Phone, day and night |

## 7. When we change a rule ourselves

Whoever has paid keeps what was said on that day. Nothing gets worse for anybody without 30 days to say no **(proposed)**.

| What changes | First day | Who hears it | What stays |
| --- | --- | --- | --- |
| A fee goes up, or a trial or the time as an early partner ends | The last day of a trial or a partner plan is named on the agreement and kept with the signature (`roastery_agreement`), and we still write 30 days before it. Everything else: 30 days after our letter, not sooner (`firstDayOf`). The database refuses an earlier day, and a trial that is cut short (`fees_rise_with_notice`) | Every shop on the plan: 5.27. Whoever gives notice before that day (9.6) keeps the old rate until the last order: the new row is taken away again | Each order keeps the rate it was sold at |
| A fee goes down | The same day | The same page, with other words | The same |
| The rates of a plan (10.13) | A row of rates never changes once a shop has it (`fee_rule_stays`). Other rates are the next version of the plan with a first day (`fee_plan.starts_at`): 30 days after our letters if one of them is higher (`plan_rises_with_notice`), the same moment if they are lower. At most 90 days ahead **(proposed)**, and so do our terms, the agreement and the points: so long we know who had the letter (`mayBegin`). One version waits at a time. Rates of a plan that nobody ever had change at once | Every shop on the plan, also one that has given notice, because it can still stay, and a shop that has signed for it and is not open yet: 5.27 | Orders keep the rate of their day. Whoever gives notice before the first day keeps the old rates until the last order |
| A higher fee that we take back before its first day | It does not come (10.13). Whoever has signed for it pays what the others pay. If one of today's rates is higher than what they have signed, it cannot be taken back **(proposed)** | Everybody who heard of it: 5.27, with other words. Whoever has given notice reads that it still counts, and where they take it back. If another change is on its way by then, it says so | The rates of today |
| The agreement (10.13) | 30 days after our letter, which says what is different (`agreement_version`). The very first version counts from the day we name. Before its first day, and before anybody has signed it, we can take a new version back | 5.27. The owner signs on 6.7. Without that new orders wait from the first day. When we take it back: 5.27, with other words | Orders from before |
| We stop working with a shop (10.8) | 30 days after our letter, the same as the other way round (6.7). At once only if somebody could be hurt, or a name or a license was not true: then new orders stop that minute (`held_because`), and the letter follows | The shop, by email. The log keeps why | What people paid for: made until the last day, or given back like a roast that is called off (8.19). The last payout comes as always |
| Terms and privacy (11.9, 11.10) | 30 days after our letter (10.13, `terms_change`). The texts themselves come with a new version of the website. Until the first day both pages say what will be different | Everybody with an account: 5.27, with other words. When we take it back: 5.27 once more, for whoever had the first letter | An order keeps the terms of its day. For a new use of what we already have we ask first |
| The price of a coffee that somebody gets regularly (1.1) | Lower: with the next charge. Higher: the turn after the one in whose email we said it (`priceOfTurn`). The same for shipping. The shop gets the old price once more | Whoever gets it, in 5.50 | A turn that was announced keeps its amount |
| What points are worth, or how long they stay (10.14, 1.1) | Better: at once, or the day we name. Worse (more points for a dollar, or fewer months): 30 days after our letter. Fewer points for new orders is not worse, because nobody has those yet. One change waits at a time, and until its first day we can take it back | Worse: everybody who has some, `points_change`. Taken back: whoever had that letter, `points_stay` | Points that were used, and what an order brings that was paid before |
| The $3.00 (10.14) | The day we name, or at once. Another amount is another row of `promo_rule` that begins where the one before ends, and only one counts at a time (`promo_rule_one_at_a_time`) | Nobody, it is or is not on the page | A checkout that was open. When a bag of an older order is replaced, the discount of its day counts |
| A tax rate | The day the state names (`valid_from`) | Nobody | Orders from before |
| A number of a city (10.16) | At once, on every page, in every email and in the policies (`CityPromises`). Five of them stand in the terms: how long a bag waits, the extra days after a closed door, when a box counts as lost, how long somebody can report a problem, and in how many hours we answer. If one of these gets worse for customers, a letter about our terms has to have come first, at most 60 days before | Nobody, or everybody with the letter about our terms | An order keeps the rules of its day (`orders.city_rules`). A deadline is stored as a moment |

## 8. What the law asks, and where it is kept

Read on December 24, 2026. Not legal advice: the lawyer reads this table before the opening.

| Rule | What it wants | Where |
| --- | --- | --- |
| Marketplaces and their bigger sellers, from 200 orders and $5,000 in a year ([15 U.S.C. 45f](https://www.law.cornell.edu/uscode/text/15/45f), [FTC](https://www.ftc.gov/business-guidance/resources/INFORMAct)) | Bank, tax number, name, phone and email, checked within 10 days, and each change too | Stripe checks name, tax number and bank. A new email gets a code, a new phone a call with six numbers, a new address needs the new license |
| | Once a year the seller says that all of it is still right. Without an answer: no new orders | 9.9, 5.80, `details_check`, `mayTakeOrders`. We ask every shop, so nobody has to count |
| | From $20,000 a year: name, address and contact next to the goods | “Sold by …” on every coffee and every roastery page, from the first order on |
| | A way to report something, online and by phone, next to the goods | “Report a concern” on every coffee page, 11.8 with a phone number. A machine may answer |
| Orders by internet ([16 CFR 435](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-435)) | Send it on the day we said, or let the customer choose. The money back within 7 working days | “When the customer chooses”, part 1. A refund goes to Stripe in the same minute |
| Email that sells something ([FTC](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)) | A postal address, and a way to stop that takes one page and no sign-in, within 10 working days, for good | Every email, 4.12, `email_off`. Also the sales email that the operator copies (10.12) |
| Orders that repeat (1.1, [Illinois, 815 ILCS 601/10](https://ilga.gov/ftp/ILCS/Ch%200815/Act%200601/081506010K10.html), read on December 25, 2026) | Before the yes, close to the button: that it goes on until it is stopped, how to stop, what is charged and that it can change, and whether there is a smallest number. A yes to exactly that. A message to keep with the same. Whoever starts online must be able to stop online, without steps that hold them up | 12.6 and its checkout, 5.49, 12.7 with one more tap. No email is asked for a term that is shorter than a year, and we send one before each charge |
| | Two bills of 2026 ([SB 3228](https://my.ilga.gov/ftp/legislation/104/SB/10400SB3228.htm), SB 3562) wanted a message at least three days before a higher price, and one link that stops everything. The second got further and [went back to a committee](https://www.billtrack50.com/billdetail/1964438) on July 2, 2026. They may come again: the lawyer looks | We say a higher price a whole turn before, so at least a week. 12.7 stops an order with one more tap |
| Food that could make somebody ill ([21 U.S.C. 350f](https://codes.findlaw.com/us/title-21-food-and-drugs/21-usc-sect-350f/)) | A report within 24 hours, by whoever has to register | PROBLEMS.md, part 4 |
| Sales tax, 1099-K | | NUMBERS.md, ARCHITECTURE.md |
| A privacy policy ([California](https://law.justia.com/codes/california/code-bpc/division-8/chapter-22/section-22575/) wants it from every site that keeps something about people who live there, [Apple](https://developer.apple.com/app-store/review/guidelines/) and [Google](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) for the app) | What we keep, who else gets it, how to see and change it, how we tell about a change, from which day, what “Do Not Track” does. For the app also how long, and whom to ask | 11.10. One line for each kind of thing we keep (JOBS_AND_MESSAGES.md, part 5) |
| Deleting an account ([Google](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en), [Apple](https://developer.apple.com/app-store/review/guidelines/)) | Inside the app, and for Google on a web page too | App 8.33, 4.7 |
| Pictures somebody else owns ([Copyright Office](https://www.copyright.gov/dmca-directory/faq.html)) | A named person for complaints, registered for $6 every three years | 11.9, “Pictures and words”. The operator registers it |

## 9. Every situation, with its pages

135 situations. The first 100 stand at the start of the design files too: customers and you in the website and the app, owners in the roastery file. Cafés and offices, and numbers that come in by themselves, came with version 1.2 of the plan. The counter, the tablets and the phones of a team came with the app for roasteries. Its pages stand behind “Shop app”, and C.1 to C.13 are those of the customer’s app at the counter.

Each one that has pages on the website has at least one browser test. The test says so with a tag, so `playwright test --grep "@s13\b"` runs everything about situation 13, and a full run fails if a situation has no test (`apps/e2e/src/lists.ts`).

### Getting in

#### 1. From the app store to the first bag

Nothing is forced. No account, no location, no notices needed to buy.

- **App:** 1.1 On the home screen → 1.2 Opening → 1.3 Welcome → 1.5 Where are you? → 1.6 System question: location → 1.8 Taste, 1 of 3 → 1.9 Taste, 2 of 3 → 1.10 Taste, 3 of 3 → 1.11 Your first matches → 1.12 Why notifications → 1.13 System question: notifications → 2.5 Today, first visit → 3.15 Coffee, full screen → 3.18 Size and grind → 3.19 Added → 4.1 Bag → 4.9 Check out without an account → 4.14 Add an address → 4.10 How to pay → 4.22 Ordered, without an account
- **Website:** 1.27 Home, before we know where → 1.19 Choose your neighborhood → 1.1 Home, new visitor → 1.3 All coffee → 1.13 Coffee page → 1.14 Add to bag → 2.1 Bag → 2.3 Checkout → 2.7 Order confirmed → 5.2 Receipt
- **Rule:** “Skip” works on every question. Until somebody says where they are, all pages speak of the whole city, and the next roast stands first. We never ask on arrival. The bag stays on the phone until there is an account, then moves into it.

#### 2. Lives too far away

Someone types a place with no roastery nearby.

- **App:** 1.7 Type a neighborhood → 1.21 Too far away for now → 2.5 Today, first visit
- **Website:** 1.19 Choose your neighborhood → 1.25 Too far away for now → 1.26 You are on the list
- **Rule:** “Near” means within 40 miles of a roastery that takes orders. We keep the email for that one message only.

#### 3. Signs in, or joins

Email code, Apple, Google or passkey. One button for new and old customers.

- **App:** 10.8 Sign in to keep this → 1.14 Sign in or join → 1.16 Your email → 1.17 Enter the code → 1.19 Next time, just look at it → 1.20 Name for pickup → 2.1 Today, running low
- **Website:** 4.1 Sign in → 4.2 Enter the code → 1.2 Home, returning customer → 5.1 Sign-in code → 5.25 New sign-in → 5.28 Welcome
- **Rule:** A code works 10 minutes and 5 tries. Older orders made with the same confirmed email join the account by themselves.

#### 4. Signing in goes wrong

Wrong code, old code, second account, signed out from somewhere else.

- **App:** 1.18 Wrong code → 1.22 Code expired or too many tries → 1.23 You already have an account → 1.24 Signed out from another device → 1.15 Sign in with a passkey
- **Website:** 4.8 Wrong or old code → 4.11 Code ran out, or too many tries → 4.10 You already have an account
- **Rule:** “We know you already” shows only after Apple or Google confirmed the email, so nobody can test whose email has an account. Somebody with two accounts writes to us and types a code from each email. Then orders, points, addresses and regular orders move to the one that stays (10.20). Cards lie at Stripe with the account that goes. If the one that stays has a number there of its own, the old one is deleted with its cards, money that a bank has set aside is let go, and the regular orders that came along wait until somebody picks a card (`regular_waits`). The same coffee in both goes on once.

#### 5. Scans the code on the roaster’s counter

Opens the website, not a store. This customer belongs to the roaster.

- **App:** 9.16 A roaster’s QR code opens the web first
- **Website:** 1.12 Arriving from a roastery’s QR code → 1.14 Add to bag → 2.1 Bag → 2.3 Checkout → 2.7 Order confirmed → 5.4 Ready for pickup → 3.2 Order: ready for pickup → 5.5 Picked up, not you?
- **Rule:** 0% commission, no $3.00 discount, no points on these orders. It stays that way for good.


### Finding and buying

#### 6. Looks around first

By taste, by date, on the map, by neighborhood, or by name.

- **App:** 3.1 Shop → 3.5 Fruity and bright → 3.6 Filter by taste → 3.7 Change area → 10.7 Location is off → 3.8 Map with a list you can pull up → 3.9 Map, one roaster picked → 3.10 All roasters → 3.11 Roastery → 3.12 Roast schedule → 3.26 Search → 3.27 Search, while typing → 3.28 Search results → 3.29 Nothing found
- **Website:** 1.3 All coffee → 1.6 Coffee, by taste → 12.3 Taste quiz → 12.4 Taste quiz, result → 1.7 Coffee, filters → 1.8 Roasters → 1.9 Roasters on the map → 1.10 Neighborhood page → 1.11 Roastery page, with its full schedule → 1.13 Coffee page → 1.17 Search results → 2.2 Empty bag
- **Rule:** Every coffee shows a real date. What is ready stands first, the freshest roast first, then the next roast, then the closest roaster, then the roaster’s own order. Nobody can pay for a better place. “Close in taste” means the same taste, then tasting notes in common. Roasteries that have not joined stand in the same lists, with a link to their own website.

#### 7. Wants coffee today

A bag that is already roasted.

- **App:** 3.3 Ready now → 3.32 A coffee that is ready now → 3.19 Added → 4.1 Bag → 4.16 One press and a glance → 4.21 Ordered → 5.6 Ready to pick up
- **Website:** 1.4 Coffee, ready now → 1.22 A coffee that is ready now → 2.1 Bag → 2.3 Checkout → 2.7 Order confirmed → 3.2 Order: ready for pickup
- **Rule:** A paid bag is taken off the shelf count at that moment. A ready bag leaves the page 7 days after its roast. The shop has an hour to put it aside. So in the last hour before the door closes, for the day or for a break, it is promised for the next time it opens (`opensNext`), and no page says “today” anymore.

#### 8. Wants it from the next roast, from two roasters

One bag, one payment, two orders.

- **App:** 3.4 Roasting this week → 3.15 Coffee, full screen → 3.31 Coffee, Pink Bourbon → 4.1 Bag → 4.5 Change size or grind → 4.6 Pick up or ship → 4.7 Check out by card → 4.13 Ship to → 4.10 How to pay → 4.11 Add a card → 4.12 Scan a card → 4.17 Paying → 4.21 Ordered → 4.23 Added to your calendar
- **Website:** 1.5 Coffee, roasting this week → 1.13 Coffee page → 2.1 Bag → 2.3 Checkout → 2.7 Order confirmed → 5.2 Receipt
- **Rule:** Each roaster gets its own order (EB-1042-A and B), its own dates, its own refund.

#### 9. Two dates at one roaster

One coffee is ready today, the other roasts on Tuesday.

- **App:** 4.1 Bag → 4.24 Two dates at one roaster
- **Website:** 2.1 Bag → 2.8 Two dates at one roaster
- **Rule:** “One trip” is the default. “Two trips” makes two orders. The $3.00 and the first-order fee count once for both. With one trip the order has the day of the later roast. What happens to one roast is nothing about the bag of the other one ([0043](decisions/0043-one-trip-two-roasts.md)).

#### 10. It cannot be bought right now

Roast full, sold out, roaster away, roaster not here, old link.

- **App:** 3.33 This roast is full → 3.22 Sold out → 3.23 We will tell you → 4.26 A roaster that does not ship → 3.35 A roastery that takes a break → 3.24 A roaster that is not here yet → 3.25 You will hear once → 10.9 The link is old
- **Website:** 1.23 This roast is full → 11.5 Coffee sold out for the season → 1.24 A roastery that takes a break → 1.15 A roastery that has not joined → 1.16 After asking to be told → 1.18 Search, nothing found → 1.26 You are on the list → 11.4 Page not found
- **Rule:** A full roast moves the order to the next one before paying, never after. Every dead end offers something to buy today.

#### 11. The bag waited for days

Dates passed, a coffee sold out.

- **App:** 4.25 Things changed while your bag waited
- **Website:** 2.9 Things changed while your bag waited
- **Rule:** We check the bag each time it opens and again before paying. A bag does not hold stock.

#### 12. The address is a problem

Apartment missing, or outside Illinois.

- **App:** 4.14 Add an address → 4.27 Is this address right? → 4.15 We do not ship there yet
- **Website:** 2.10 Is this address right? → 11.7 We do not ship there yet
- **Rule:** USPS checks each new address. The customer can overrule it. If the box then comes back, the new postage is theirs, and the page has said so.

#### 13. Paying goes wrong

Bank says no, bank asks, signal drops, total changes, roast closes.

- **App:** 4.18 Card declined → 4.28 Your bank asks if it is you → 4.29 The signal dropped while you paid → 4.19 The total changed → 4.20 The roast closed while you paid
- **Website:** 2.4 Checkout: card declined → 2.11 Your bank asks if it is you → 2.12 The connection dropped while you paid → 2.5 Checkout: total changed before paying → 2.6 Checkout: the roast date moved
- **Rule:** Every payment has one key, so pressing twice never charges twice. In each case the bag is kept.

#### 14. Uses points, and gets new ones

Version 1.1.

- **App:** 8.5 Points → 8.6 How points work → 4.8 Check out with points → 4.21 Ordered → 5.14 Picked up → 8.5 Points
- **Website:** 12.1 Points → 12.2 Using points at checkout → 5.52 Points run out soon
- **Rule:** Points arrive when the customer has the coffee, not when they pay. A refund takes back the points for that bag and returns the ones that were used. “Use 184P” is off until somebody switches it on, and at least 50¢ stays on the card.


### From paid to in your hands

#### 15. Looks at an order without opening the app

- **App:** 9.2 Press and hold a notice → 9.5 Live order while you do something else → 9.7 Widgets on the home screen → 9.8 Small widgets on the lock screen → 9.9 While it charges → 9.10 Press and hold the icon → 9.11 Ask by voice → 9.12 Quick controls → 9.13 Found by the phone’s own search → 9.14 On a watch
- **Rule:** These places show the next order and the bag that runs out. Paying always happens in the app itself.

#### 16. Changes or cancels

Until the roaster’s order-by time.

- **App:** 5.4 Waiting for the roast → 5.30 Change an order → 5.19 Cancel an order → 5.20 Cancelled → 5.34 Where is my refund?
- **Website:** 3.1 Order: waiting for the roast → 3.18 Change an order → 5.45 Order changed → 3.9 Cancel an order → 5.16 Order cancelled → 3.22 Where is my refund?
- **Rule:** Grind, name, pickup or shipping can change. Another size or coffee is a new order. The refund goes out in the same minute. A ready bag that is set aside already keeps its grind and its name ([0046](decisions/0046-a-ready-bag-is-taken-away-at-once.md)). After a cancel somebody puts it back.

#### 17. Too late to cancel

The coffee is roasted.

- **App:** 5.21 Too late to cancel → 5.11 Ship it instead
- **Website:** 3.10 Too late to cancel → 3.39 Ship it instead
- **Rule:** A friend can pick it up, or it can be shipped for the postage.

#### 18. The roast moves, or cannot happen

The roaster’s side.

- **App:** 5.31 The roast moved → 5.22 The roaster cannot make it → 5.34 Where is my refund?
- **Website:** 3.19 The roast moved → 5.38 Roast moved → 3.15 The roaster cannot make it → 5.17 The roaster cannot make it → 3.22 Where is my refund? → 5.8 Refund
- **Rule:** Moved: no answer means yes, but only once. When the day moves again and nobody answers, the money goes back. Cannot be made: no answer means a full refund. If it is only one of several coffees, the money for that one goes back and the order goes on without it: nobody looks for it, counts it, or asks how it was.

#### 19. It is not ready when it should be

The shop did not press “Ready”.

- **App:** 5.45 Not ready yet
- **Website:** 3.43 Order: not ready yet
- **Rule:** We ask the shop at once, and the page says so, so nobody drives there for nothing. A day later the customer chooses: wait, or all the money back. The roastery gets nothing for it then.

#### 20. Picks it up

The normal way.

- **App:** 9.1 Notices on the lock screen → 9.4 Live order on the lock screen → 9.6 Live order, opened → 5.6 Ready to pick up → 3.14 Directions → 5.7 At the counter → 5.14 Picked up → 6.3 One bag, day by day
- **Website:** 5.3 Just roasted → 3.40 Order: roasted → 5.4 Ready for pickup → 3.2 Order: ready for pickup → 5.5 Picked up, not you? → 3.41 Order: picked up → 3.14 Would you buy it again?
- **Rule:** Handing over releases the money to the roaster, sends “Picked up. Not you?”, and puts the bag on the shelf.

#### 21. Pickup with a twist

A friend goes, they want a code, the door is closed, no time.

- **App:** 5.9 A friend picks it up → 5.8 Code, if they ask → 5.10 In your wallet → 5.33 The shop was closed → 5.11 Ship it instead
- **Website:** 3.6 Pickup code → 5.37 Friend picks up → 3.21 The shop was closed → 3.39 Ship it instead
- **Rule:** Closed during its own hours, or not ready: two more days, free shipping, or the money back. The roaster pays.

#### 22. Nobody comes

Day 5, day 7, and after.

- **App:** 5.12 Last day to pick up → 5.13 Not picked up in time → 5.11 Ship it instead
- **Website:** 5.6 Still waiting for you → 5.36 Last day for pickup → 3.42 Not picked up in time → 3.39 Ship it instead
- **Rule:** Held 7 days. Then there is no refund, and the roaster is paid. For 7 more days the customer can still come for it, or have it shipped once for the postage.

#### 23. It is shipped

The normal way.

- **App:** 5.15 On its way → 5.17 Delivered → 6.1 Shelf
- **Website:** 5.7 Shipped → 3.3 Order: on its way → 5.46 Delivered → 3.4 Order: delivered
- **Rule:** The roaster’s money is released at the first USPS scan.

#### 24. The box has a problem

Late, sent back, or “delivered” but not there.

- **App:** 5.16 A day late → 5.32 The box came back → 5.35 It says delivered, but it is not here → 5.38 A person is looking at it → 8.38 Our answer
- **Website:** 5.47 The box is late → 3.37 Three days late: you choose → 5.48 The box came back → 3.20 The box came back → 3.23 It says delivered, but it is not here → 3.26 A person is looking at it → 5.22 Problem sorted
- **Rule:** Three days late: new bag or money back. Address wrong: new postage. USPS wrong: sent again for free, or the money back. Back at the shop and no answer: it waits there for 7 days.

#### 25. Something is wrong with the bag

Wrong grind, missing, torn, old date.

- **App:** 5.23 What went wrong? → 5.24 Take a photo of the label → 5.25 How should we fix it? → 5.26 Sorted
- **Website:** 3.11 Report a problem, step 1 → 3.12 Report a problem, step 2 → 5.41 We got your report → 3.13 Report a problem, done → 5.22 Problem sorted → 5.67 One question after a problem
- **Rule:** Up to $25 and a first report: solved at once. More than that, or a third report in 90 days: a person looks first. The roastery pays, because the bag was its work. A new bag is an order of its own with nothing to pay, so you can follow it.

#### 26. It tastes burnt or stale

The beans, not the customer’s taste.

- **App:** 5.23 What went wrong? → 5.39 It tastes burnt or stale → 5.24 Take a photo of the label → 5.26 Sorted
- **Website:** 3.11 Report a problem, step 1 → 3.29 Something is off with the beans → 3.13 Report a problem, done → 5.22 Problem sorted
- **Rule:** A very fresh bag gets a word of patience first. One report: we pay. Two about the same roast: it is the roast, the roastery pays and checks the batch.

#### 27. Something is in it, or someone felt ill

The one case that never waits.

- **App:** 5.23 What went wrong? → 5.41 Something nobody should drink → 8.38 Our answer → 5.42 Please do not drink this one
- **Website:** 3.11 Report a problem, step 1 → 3.31 It could make someone ill → 10.25 Stop a batch, for safety → 3.34 Please do not drink this one → 5.58 Please do not drink it
- **Rule:** The batch goes off sale by itself and the operator’s phone rings, day and night. No deadline, no photo needed, no limit. The money goes back the next day, unless you want a new bag.

#### 28. Trouble at the counter

It is not ready, they cannot find the bag, or somebody else took it.

- **App:** 5.44 Trouble at the counter → 5.33 The shop was closed → 8.38 Our answer
- **Website:** 3.32 Something went wrong at the counter → 3.35 Talking with us → 5.66 Your bag was found
- **Rule:** The roastery gets the question on its screen at once. “That was not me”: 24 hours to answer, then we believe the customer.

#### 29. Charged twice, or the refund is not there

- **App:** 5.23 What went wrong? → 5.27 Ask about an order → 8.38 Our answer
- **Website:** 3.11 Report a problem, step 1 → 3.33 Something about the payment → 3.35 Talking with us
- **Rule:** Almost always a hold by the bank, not a second payment. The page looks it up and explains it.

#### 30. Does not like the taste

Once per customer.

- **App:** 5.23 What went wrong? → 5.40 A tip before the refund → 5.36 I do not like the taste → 5.37 Refunded
- **Website:** 3.11 Report a problem, step 1 → 3.30 A tip first → 3.24 I do not like the taste → 3.25 Refunded → 5.42 We said no → 3.16 Ask us to look again
- **Rule:** One bag, from our own money. The second time the answer is no, and a different person can look again.


### At home, and coming back

#### 31. Opens the app, just to look

The first tab picks the one thing that matters now.

- **App:** 2.1 Today, running low → 2.3 Today, ready to pick up → 2.2 Today, coffee in the next roast → 6.14 About to run out → 2.4 Today, morning with a fresh bag → 2.6 Today, nothing on the way
- **Rule:** Ready to pick up comes first, then a bag that runs out, then the next roast, then a bag at its best. If nothing matters, it says when to order next.

#### 32. Drinks it

Best day, brew timer, one question.

- **App:** 2.4 Today, morning with a fresh bag → 6.9 How to brew it → 6.10 Brew, get ready → 6.11 Brew, blooming → 6.12 Brew, pouring → 6.13 Brew, done → 5.28 Would you buy it again? → 5.29 Kept for next time → 5.43 Not for me: what was off? → 6.17 My note
- **Website:** 5.11 Would you buy it again? → 3.14 Would you buy it again? → 3.38 Not really: what was off? → 12.8 My coffee notes, where every answer and every note can be changed
- **Rule:** “Would you buy it again?” is asked once, a week later. “Not really” gets one more tap: what was off? The roaster sees totals only, from five answers on. After a brew: sour means one step finer next time, bitter one step coarser.

#### 33. Follows a roaster, or asks to be told

- **App:** 3.11 Roastery → 3.13 What to hear about → 8.7 Following → 8.17 Notifications → 2.7 Notices
- **Website:** 1.11 Roastery page, with its full schedule → 4.6 Roasters you follow → 4.5 Email settings → 5.10 Roast day, for followers → 5.24 Tell me when they open → 5.9 A roastery you asked about opened → 5.18 Back in stock → 4.12 Emails stopped, without signing in
- **Rule:** One message for each thing they asked for. Before a roast it comes at 8:00 am on the last day to order. One tap in the email stops it, without signing in.

#### 34. It runs out

About three days before the last cup.

- **App:** 6.14 About to run out → 9.3 Buy from a notice → 3.21 Buy again in two taps → 4.16 One press and a glance → 6.15 Finished a bag
- **Website:** 12.5 Home, returning customer → 1.13 Coffee, with the size and the grind of the last time → 1.14 Add to bag
- **Rule:** A 12 oz bag is about 18 cups. How fast somebody drinks is their own answer at first, and from the third delivery on what they really used. The oldest roast goes first. We say it only if nothing else is at home or on its way, and a roast can still arrive within two days of the last cup. Between 7 am and 9 pm, one such notice a day.

#### 35. Buys the same again

- **App:** 5.1 Orders → 5.3 Press and hold an order → 5.18 Receipt → 3.19 Added → 4.1 Bag
- **Website:** 3.7 Your orders → 3.5 Receipt → 1.14 Add to bag → 2.1 Bag
- **Rule:** Same size, same grind, today’s price, next roast. If the coffee is gone, its page says when it comes back and shows one like it.

#### 36. Has a bag from somewhere else

Any roaster, here or not.

- **App:** 6.2 Empty shelf → 6.6 Scan any bag → 6.7 Found it → 6.8 Type it in → 6.1 Shelf → 6.3 One bag, day by day → 6.5 Bag actions → 6.16 What I have tried
- **Rule:** The phone itself reads name and roast date, and the picture never leaves it. If it cannot, three lines by hand. The best days, the brew timer and the reminder work for this bag too.

#### 37. Gets it regularly

Version 1.1.

- **App:** 7.3 Start a regular order → 7.4 Started → 7.1 Regular orders → 7.6 Skipped one → 7.7 Change it → 7.8 Pause → 7.9 The card did not work → 7.10 The coffee is gone for the season → 7.11 Stop → 7.12 Stopped
- **Website:** 12.6 Send it regularly, on the page of a coffee → its checkout → 2.7 Thanks → 5.49 Regular order started → 5.50 Before a regular charge → 12.7 Your regular order → 5.51 The card did not work
- **Rule:** One regular order is one size of one coffee, ground one way, every week, every two or every four (`EVERY_WEEKS`; a month would be 12 times a year, four weeks are 13). It needs an account. Paying the first one begins it, and the price, the rhythm and how to stop stand beside that button. The exact words are kept with the yes (`subscription.agreed_terms`), and after a change the words before it as well.
- **Which roast:** The one on the day of the rhythm, or the closest one: up to 3 days away for every week, 6 for every two, 10 for every four (`roastFor`). Four weeks after a roast is one day further than we know the roasts, so a turn without the roast of its very day waits until a closer one cannot come anymore (`knownUntil`). Until then the page names the closest day on which the shop roasts now (`likelyDay`). Never the same roast twice. Only rhythms that the roast days can keep are offered (`rhythmsFor`). Its bags keep their place in the roast from the day we know it, and the shop sees them on its roast plan before they are charged.
- **Paying:** At 8:00 am the day before orders close we say the exact amount and ask the bank to set it aside. When orders close it is charged, and it is an order like every other one. Until that moment everything can be changed: skip, take it after all, another card, another coffee, a pause of four or eight weeks or without an end, stop. If the bank says no, we write at once, and the coffee keeps its place until orders close.
- **When nothing comes:** No card that works, sold out, no roast, the roast is full, the shop is away, or we were too late ourselves (more than two hours after orders closed). Then nothing is charged and we say so. After three turns in a row without a card it waits (`CARD_FAILS`). A coffee that is over makes it wait, too, until another one is picked.
- **A break of the shop:** One that is over before orders for a roast close takes nothing away: we say the amount the day before as always, and charge when orders close, if they are back by then (`canComeOn`).
- **The way is gone:** The shop does not ship anymore, or has closed its counter. Nobody makes a pickup out of a box without asking, so it waits (`NotSo`), and we write on the morning on which we would have named the amount. The same when the shop does not grind it like that anymore, or when it goes to a state where nobody mails coffee **(proposed)**. They pick the other way, and it goes on. What was set aside before that still comes as it was. The owner reads on the page “Place” how many people it touches. When the way is there again, they turn it on by hand, like after a coffee that is for sale again.
- **What the page says first** (`regularNow`, and `turnNow` for each of its days) **(proposed)**: that they paused it themselves, also if the coffee is over since then. Then what keeps the next one from coming, and only after that a card that did not work, because another card does not help as long as nothing can come. Sold out is the exception: the card is named, because the coffee can be there again until orders close.
- **What it costs:** Part 7. No first-order discount and no points on later turns. Points are earned as always.

#### 38. Gives it, or brings a friend

Version 1.2.

- **App:** 3.30 Share a coffee → 9.17 A coffee sent to a friend → 8.10 Send coffee as a gift → 8.11 Write the note → 8.9 Bring a friend → 1.4 Opened from a friend’s invite
- **Website:** 12.9 Send as a gift → 5.53 Somebody sent you coffee → 12.12 The person who gets the gift → 12.10 Invite a friend
- **A friend’s link:** `eightblocks.market/hi/dana` (App 1.4). It says what both get and shows three coffees. Whoever opens their own link, or has ordered here before, reads so there, and gets a link of their own. The rules: PRODUCT.md, “Bringing a friend”.
- **A gift** is one coffee from a roast, in a box, with a card. The giver is the customer: they pay the ordinary price, get the news and the points, can cancel until orders close, and decide when something goes wrong. The friend only drinks it. So nobody asks the giver how it was, it stands neither under “Running low” nor under “What I have tried”, and an address that somebody else typed makes nobody a known customer (`doorOf`): the first own order of the friend is still a first one.
- **Where it goes:** The giver types the address, or lets the friend say where it goes and how it is ground (5.53, 12.12). The link in the email is signed and says no name. Only the one in the newest letter works. Until orders close the friend can say it anew. The giver reads the city, never the street, and cannot change it anymore. If the giver types the address after all, the link ends.
- **While nobody has said it:** The bag keeps its place in the roast, and the shop sees it on the roast plan, in no amount. Orders for the roast close: it moves to the next roast with room, and we ask once more (`whenGiftWaits`). No such roast, or 14 days after paying (`GIFT_DAYS`): the giver gets all the money and the points back, and it counts against nobody. The giver can write again, also to another email: 3 times a day, 8 letters in all. If the letter comes back, we tell the giver.
- **The box:** The shop prints a card with the note (`/roaster/{shop}/cards`). Nothing in the box shows a price. The note stands on the page of the friend and on the card, never in our email, so that nobody sends words of their own through our mail.
- **When something goes wrong:** Like every order, and the giver decides. A new bag is a gift for the same person. A box that came back because of the address: the giver asks the friend and types the whole one. The page of the friend (12.12) says the same as the one of the giver, without a price: that the box is late, that the mail brings it back, that nobody knows a day while the giver decides, that the giver picks it up, and why another bag comes. What we write to the giver never speaks as if the bag were in their own kitchen.


### Help, trouble, goodbye

#### 39. Looks for an order without an account

- **App:** 8.2 You, not signed in → 8.37 Find an order without an account → 1.17 Enter the code → 5.4 Waiting for the roast
- **Website:** 3.17 Find an order without an account → 3.27 Check your email → 5.30 Find my order → 3.28 The link is too old → 3.1 Order: waiting for the roast
- **Rule:** We never say whether an email has orders. The link works 24 hours.

#### 40. Needs a person

- **App:** 8.24 Help → 8.25 When is coffee at its best? → 8.26 Write to us → 8.27 Sent → 8.38 Our answer → 3.36 Report a concern
- **Website:** 11.2 Help → 11.8 Report a concern → 11.12 We have your report
- **Rule:** First answer within 4 working hours, Monday to Friday, 9 to 5. A concern about a roastery can also be phoned in, day and night.

#### 41. No signal, or we are down

- **App:** 10.1 No signal → 5.7 At the counter → 5.8 Code, if they ask → 10.2 No signal, shop → 10.3 We are down → 10.4 Something did not load → 10.6 Loading → 10.5 Update needed
- **Website:** 11.6 We are down → 10.1 Overview → 10.30 What broke
- **Rule:** Name, code, orders, shelf and brew guides are kept on the phone. A pickup never depends on a signal. If only one page breaks, it says so and loads again on a tap, and we hear of it within five minutes, without whom it hit.

#### 42. New phone, lost phone, notices off

- **App:** 8.21 Sign-in → 1.24 Signed out from another device → 1.15 Sign in with a passkey → 8.18 Notifications are off on the phone
- **Website:** 5.25 New sign-in → 4.1 Sign in
- **Rule:** “Sign out everywhere” works from any device. Without notices, every order message still comes by email.

#### 43. A new address, a new email, a new card

- **App:** 8.1 You → 8.3 Name and email → 8.4 Change email → 8.12 Addresses → 8.13 Edit an address → 8.14 Cards → 8.15 Remove a card → 8.32 Sign out
- **Website:** 4.3 Account → 4.4 Addresses and cards → 4.9 Add an address → 5.44 Email changed
- **Rule:** A new email works after a code sent to it. The old address hears about it and can change it back for 7 days.

#### 44. Leaves

- **App:** 8.22 Privacy → 8.23 A copy of my data → 8.33 Delete my account, 1 → 8.34 Delete my account, 2 → 8.35 Delete my account, 3 → 8.36 Account deleted
- **Website:** 4.3 Account → 4.7 Delete account → 5.23 Account deleted
- **Rule:** Open orders finish first. Names and addresses go, amounts stay without a name because tax law asks for them.


### An owner gets the page

#### 45. Finds it and proves it is theirs

Two minutes, on the phone at the counter.

- **Website:** 6.1 For roasteries → 6.2 Earnings calculator → 6.3 Find your roastery → 6.4 Prove it is yours → 5.19 Code to claim a page → 6.12 Type the code we sent → 6.18 The page is yours → 5.55 Your page is yours
- **Rule:** A code to the email on their own website is enough. The page is theirs at that moment, without a license and without us.

#### 46. The email is old, the phone rings

- **Website:** 6.4 Prove it is yours → 6.16 We call your shop → 6.17 Other ways to prove it → 6.10 Waiting for our check
- **Rule:** We call the public number and read six numbers. Or one word on their website, a message from their Instagram, a visit, the license.

#### 47. Wants the page, not the orders

- **Website:** 6.18 The page is yours → 6.19 Your page, without orders → 8.8 Your page → 1.15 A roastery that has not joined → 5.14 To a listed roastery: monthly report
- **Rule:** Free for good. They see how many people looked, clicked, and asked to order. The numbers tools work here too.

#### 48. We visited and typed everything

The first ten roasteries will mostly join like this.

- **Website:** 10.23 Prepare a shop for an owner → 5.56 Prepared after a visit → 6.20 We prepared it, you check it → 6.21 We look once, then you are open → 5.20 Your page is approved
- **Rule:** We type on a copy, so nothing is public before their yes. The email button proves the address: somebody new comes in with it at once, somebody with an account types a code. The owner checks each line, and one press signs and asks for the opening. We never sign for anybody. Nobody opened it in 14 days, or they say no: it is deleted.

#### 49. Goes on to take orders

Seven steps, any order, about 15 minutes.

- **Website:** 6.5 Set-up checklist → 6.6 Business details → 8.4 Import your coffees → 8.6 Roast days → 8.7 Pickup and shipping → 8.8 Your page → 6.7 Roastery agreement → 6.8 Connect a bank account → 6.9 Check and open → 6.21 We look once, then you are open → 5.39 Finish setting up → 5.20 Your page is approved → 7.2 Today, before the first order
- **Shop app:** 2.11 Before the shop opens → 2.6 Before the first order
- **Rule:** The agreement shows what this shop pays, before anybody signs. We look once at page, license, and coffees, within one working day. The bank account can wait until 14 days after the first order.

#### 50. Tries it before the first customer does

Two minutes, also for whoever stands at the counter.

- **Website:** 7.2 Today, before the first order → 7.22 A test order, from both sides → 3.1 Order: waiting for the roast → 5.3 Just roasted → 5.4 Ready for pickup → 5.5 Picked up, not you?
- **Shop app:** 2.6 Before the first order → 3.9 One order → 3.4 Did they say this name? → 3.5 Handed over, with undo
- **Rule:** A test order costs nothing and never counts: not in the roast plan, the numbers, the tax, or the payout. It is gone after a day. A shop without a counter prints a label with “Test” on it instead.

#### 51. Brings the customers they already have

0% on them, for good.

- **Website:** 8.9 QR code and links → 1.12 Arriving from a roastery’s QR code → 1.14 Add to bag → 15.7 Customers → 9.3 What Eight Blocks brings you
- **Shop app:** 8.12 QR code
- **Rule:** The code by the register, a link in their newsletter, or a list of emails. Whoever comes through it stays theirs, wherever they order later.

#### 52. The food license runs out

- **Website:** 5.26 License runs out soon → 6.6 Business details → 5.33 License ran out, orders paused → 7.23 Today, orders paused
- **Shop app:** 2.10 Something is missing, so orders are off → 8.9 A page of the website, in the app
- **Rule:** We write 30 days and 7 days before. After the last day new orders pause, the page stays, and what is paid goes on. Open again on the day the new one arrives. The receipt for the renewal carries the old one 30 days further, once **(proposed)**.

#### 53. Somebody already has the page

“I work there”, or “I am the owner, and this is wrong”.

- **Website:** 6.14 Somebody already claimed it → 5.54 To the owner: someone asks for your page → 6.22 Someone asks for your page → 5.74 Someone joined the team
- **Rule:** The present owner hears it first and has three days. After that only the license decides. Name, address, and bank are locked meanwhile.

#### 54. Something on the page is wrong

Anybody may tell us. An owner may have it removed.

- **Website:** 1.15 A roastery that has not joined → 6.23 Something on a page is wrong → 6.3 Find your roastery → 5.40 Listing removed
- **Rule:** Fixed within two working days. Removed the same day.

#### 55. Not on the list, or roasting at home

- **Website:** 6.13 Add a roastery we do not have → 6.24 Roasting at home → 6.10 Waiting for our check
- **Rule:** Home roasters cannot join yet. Hours in a licensed kitchen or a friend’s licensed roastery count.

#### 56. The license cannot be read, or one thing is missing

- **Website:** 6.10 Waiting for our check → 6.11 We could not confirm it → 5.43 Something to fix before you open → 8.6 Roast days
- **Shop app:** 2.11 Before the shop opens
- **Rule:** One email names the one thing to fix. We look again the same day.


### An owner fills the shop

#### 57. Brings the coffees in from Shopify

Paste the address, check, publish.

- **Website:** 8.4 Import your coffees → 8.5 Check what came in → 8.1 Coffees → 5.69 Your own store changed → 8.20 Your own store changed
- **Rule:** Everything comes in as a draft. After that we look once a night and show what changed there. Nothing changes here without a yes.

#### 58. Uses Square, Squarespace, Wix, WooCommerce, or a spreadsheet

- **Website:** 8.23 Bring in a file → 8.24 Match the columns → 8.5 Check what came in
- **Rule:** We show where the export button is. Mugs, gear, and gift cards stay out. The columns are matched once and remembered.

#### 59. Adds one coffee

A photo of the label, or five fields.

- **Website:** 8.12 Add a coffee, the first screen → 8.2 Edit a coffee → 8.13 Photos of a coffee → 8.14 A size and its price → 8.15 A brew recipe with steps
- **Shop app:** 5.5 A new coffee from its label → 5.6 What we read → 5.7 Price, and what it leaves you → 5.8 The photo, and its color → 5.9 Everything about a coffee
- **Rule:** To go on sale it needs a name, a taste, a price, and a roast day or a ready bag. Everything else can come later.

#### 60. Changes prices

One coffee or several, with what stays on each bag.

- **Website:** 15.5 What each bag leaves → 16.12 What if? → 8.16 Change several coffees at once → 8.1 Coffees
- **Shop app:** 5.7 Price, and what it leaves you → 5.2 One coffee, what you change most
- **Rule:** Counts for new orders only. Somebody with the coffee in the bag sees the new price before paying.

#### 61. A coffee ends, a new one starts

- **Website:** 5.60 Time to order green → 16.4 Green coffee → 8.2 Edit a coffee → 8.17 Take a coffee away → 8.12 Add a coffee, the first screen
- **Shop app:** 5.2 One coffee, what you change most → 5.3 Sold out → 5.10 Green coffee
- **Rule:** “Until the green runs out” ends it by itself. Followers hear it is the last roast. Archived coffees come back with one tap.

#### 62. Has bags left over, or none at all

- **Website:** 8.3 Add bags that are ready now → 8.11 Mark a coffee sold out → 8.1 Coffees
- **Shop app:** 5.4 Bags that are ready now → 5.3 Sold out
- **Rule:** Ready bags leave the page 7 days after the roast. Sold out keeps “Tell me when it is back”.

#### 63. Wants to sell more than single bags

A set of coffees, or mugs and filters.

- **Website:** 8.21 A coffee set → 8.22 Mugs and other things
- **Rule:** Sets are coffee from one roast day. As long as one of its coffees is gone, a set is sold out, and its shop reads which one it waits for (`coffeeNow`) **(proposed)**. Mugs are shown on the page and in the “ready” email, and sold at the counter. We take nothing on them.

#### 64. Roasts on other days

- **Website:** 8.6 Roast days → 8.18 A roast day → 8.19 Move a whole roast → 5.38 Roast moved → 8.10 Add days off → 8.25 Your roaster
- **Shop app:** 4.12 Roast days → 4.11 The next roast → 4.13 Move a whole roast → 8.3 Days off
- **Rule:** A change counts from the next open roast. Moving a roast with orders tells every customer, and each can take a refund.


### An owner’s day

#### 65. Roast day

Five minutes of screen time.

- **Website:** 5.12 To the roastery: new order → 7.8 One order → 5.35 Before a roast → 7.1 Today → 7.3 Roast plan → 7.4 Change how much you roast → 16.10 Weigh a batch → 7.5 After roasting → 7.21 Stickers for the bags → 7.6 Pack list, printed
- **Shop app:** 2.1 Today, a roast day → 4.1 Roast plan of the day → 4.2 One coffee of the plan → 4.4 Weigh a batch → 4.3 Roast more or less → 4.17 A blend: what goes into each batch → 4.6 All roasted? → 4.7 Roasted, then pack → 4.8 Pack, bag by bag → 4.9 Stickers
- **Rule:** The plan covers the whole day: orders here, own website, cafés, and the shelf. It says how much green to weigh, in how many batches.

#### 66. Handing over and shipping

- **Website:** 7.1 Today → 7.10 Hand over: by name → 7.11 Hand over: code required → 7.18 Handed over, with undo → 7.12 Shipping labels → 7.19 Labels printed → 7.20 A box came back → 7.7 Orders
- **Shop app:** 2.2 Today, a pickup day → 3.1 Orders, by name → 3.2 Find a name → 3.3 Scan a code → 3.5 Handed over, with undo → 3.10 Boxes to send → 3.11 One box, before it prints → 3.12 Labels are printed → 3.13 A box came back
- **Rule:** By name. Can be undone for 10 minutes. The money for a bag is released at that moment, or at the first USPS scan. A shop can ask for the code each time: one code is then enough for all bags of that person. No two open orders of a shop have the same code.

#### 67. Forgets to press a button

“All roasted”, or “Ready”.

- **Website:** 5.79 To the roastery: did you roast today? → 7.5 After roasting → 8.19 Move a whole roast
- **Shop app:** 2.4 Nobody pressed the button → 4.6 All roasted?
- **Rule:** We ask at 6:00 pm on the roast day, and again when pickup starts. The buttons are in the email. A day later the customers may take their money back.

#### 68. Nobody comes for a bag

- **Website:** 5.78 To the roastery: nobody came for a bag → 7.7 Orders → 7.12 Shipping labels
- **Shop app:** 3.16 Nobody came for a bag
- **Rule:** After 7 days the order closes and the shop is paid. It keeps the bag for 7 more days: the customer may still come, or pay to have it mailed. Then it belongs to the shop.

#### 69. Too much work, half a roast, no green coffee

- **Website:** 7.16 Pause new orders → 5.29 Orders paused → 7.17 Only some coffees are done → 7.9 Cannot make an order → 8.19 Move a whole roast → 7.14 Message a customer
- **Shop app:** 8.2 Pause new orders → 2.5 Orders are paused → 4.19 Only some of it is roasted → 3.14 Cannot make it → 5.3 Sold out
- **Rule:** Late counts against “on time”. Only a cancel by the roaster counts against “cancelled”.
- **A break:** What is paid goes on. It ends at 8:00 am of its last day (`BACK_AT_MINUTES`), and lasts 180 days at most (`LONGEST_PAUSE_DAYS`). While it runs it can get another end (`makePauseShop`): nobody who waits for the shop reads that it is back, the owner reads the new day, and “Still paused?” counts from the change.

#### 70. Gets paid

- **Website:** 5.77 To the roastery: your money is waiting → 6.8 Connect a bank account → 9.1 Payouts → 9.2 Weekly statement → 5.13 To the roastery: weekly payout → 5.34 Payout failed → 5.31 Tax form ready
- **Shop app:** 6.10 Payouts → 6.11 One payout, to the cent
- **Rule:** Every Friday, for what was handed over or scanned the week before. The statement equals the bank deposit to the cent. No bank two weeks after the first order: new orders pause, and the money waits at Stripe.

#### 71. Staff, an accountant, a new owner

- **Website:** 9.4 Team and alerts → 5.21 Staff invite → 6.15 A team member accepts the invite → 9.7 One person on the team → 5.65 To the accountant: you are invited → 9.8 Which shop? → 5.75 The roastery changes hands → 9.6 Stop selling here
- **Shop app:** 8.5 Team → 8.6 Invite somebody → 1.5 Invited to the team → 1.3 Which shop? → 10.3 Not on the team anymore
- **Rule:** Staff never see prices or money unless the owner switches it on. An accountant sees the books and no customers.
- **It is sold** (`makeAcceptWelcome`, `payUntilNow`): In that minute the old owner gets what was handed over until then, and the sales tax on it, because the last form is theirs. Both letters go to them alone (5.13), and the pages of money show only what belongs to the new owner. Orders that are still open, invoices of cafés, and refunds that come later are the new owner’s. In that week there are two payouts, one for each bank.


### A problem, seen by the roastery

#### 72. A customer got the wrong grind

- **Website:** 5.15 To the roastery: a problem was reported → 7.13 A problem with an order → 14.1 Problems → 7.21 Stickers for the bags
- **Shop app:** 7.1 Problems → 7.3 One problem, solved
- **Rule:** The customer already has an answer. It costs the roastery a new bag. That bag is on the roast plan by itself, or goes out from the shelf today. 14 days to disagree.

#### 73. We need an answer

“I did not pick that up.”

- **Website:** 5.57 To the roastery: please answer → 14.2 A question that waits for you → 14.1 Problems
- **Shop app:** 7.1 Problems → 7.2 A question with a deadline
- **Rule:** 24 hours, one tap from the email. No answer means the customer is right.

#### 74. Does not agree with us

- **Website:** 7.13 A problem with an order → 7.15 Disagree with a decision → 5.32 Card dispute
- **Shop app:** 7.3 One problem, solved → 7.4 You see it differently
- **Rule:** A person reads both sides again within 2 working days. If the roastery is right, the money comes back in the next payout.

#### 75. Finds a bad batch before the customers do

- **Website:** 5.63 A batch lost too much → 16.9 Roast log → 14.3 Stop a batch → 5.73 From the roaster: this batch was not right → 14.4 A stopped batch
- **Shop app:** 4.15 Stop a batch → 4.16 A stopped batch → 3.19 A bag that nobody should get
- **Rule:** One button takes it off sale and writes to everyone who bought it here. Cafés get a call first. For own customers the text and the list are ready.

#### 76. The same problem again and again

- **Website:** 14.1 Problems → 14.6 Add a problem from your own shop → 14.5 What the pattern says → 7.21 Stickers for the bags → 10.24 Problems, the whole picture
- **Shop app:** 7.5 Something went wrong here → 7.6 What the pattern says
- **Rule:** Every problem from every place counts, own shop included. The page says what they have in common.


### Running the business by the numbers

#### 77. The first answer, in five minutes

- **Website:** 18.1 Start with the numbers → 18.2 1. What your beans cost → 18.3 2. What the shop costs → 18.4 3. What you sold last week → 18.12 If you also sell drinks → 18.5 Your first answer
- **Rule:** Rough numbers are fine, and the page says how rough. Usual roast loss is filled in: 12% light, 15% medium, 20% dark. A café adds its drinks, because they help to pay the rent.

#### 78. Every Monday

Two minutes of typing or one file, five of reading.

- **Website:** 18.8 Monday, two minutes → 18.7 Upload a file → 5.59 Every Monday: your week → 15.1 Every Monday: the week → 15.11 Add a note to the timeline
- **Shop app:** 6.2 The Monday review → 6.6 One number is missing
- **Rule:** What you kept, what changed, where it went, three things to do. First what has a date, then what is worth the most. Everything that can wait, waits for Monday.

#### 79. Kept less than last week, or lost money

- **Website:** 15.1 Every Monday: the week → 15.12 A week that cost money → 15.3 Sales → 15.4 One coffee → 15.9 How the numbers are worked out
- **Rule:** A week that cost money says so in the same calm words, shows how many bags would have paid for it, and puts nothing aside for tax. What happens once, like a repair, is named. Every amount can be opened down to the order or the receipt, and every formula is written out.

#### 80. Is this coffee worth it?

- **Website:** 15.5 What each bag leaves → 15.6 Where the price of a bag goes → 15.4 One coffee
- **Shop app:** 6.5 What each bag leaves
- **Rule:** Left per bag, by coffee and by place, ours included. Also how many bags a week pay for the shop.

#### 81. Thinks about a higher price

- **Website:** 15.5 What each bag leaves → 16.12 What if? → 8.16 Change several coffees at once → 15.11 Add a note to the timeline → 15.3 Sales
- **Shop app:** 6.3 One of the three things → 5.7 Price, and what it leaves you
- **Rule:** Not “will they stay?” but “how many can I lose before it was a mistake?”. Then the weeks before and after are compared.

#### 82. Green coffee runs low

- **Website:** 5.60 Time to order green → 16.4 Green coffee → 16.5 Order green coffee → 16.8 Green arrived → 16.6 One green coffee → 16.7 Count the shelf
- **Shop app:** 5.10 Green coffee → 5.11 Count the shelf → 5.12 Green arrived
- **Rule:** The last day to order counts the importer’s days plus 7 spare days. We write the email, the owner sends it.

#### 83. Rent and a big order on the same weekend

- **Website:** 5.64 The bank gets low → 16.11 Will the money be enough? → 16.5 Order green coffee
- **Shop app:** 6.12 Will the money be enough?
- **Rule:** The lowest day in the next nine weeks, and what moves it. Sure and expected money are kept apart.

#### 84. A market, a new café, Christmas

- **Website:** 16.1 The next ten weeks → 16.3 Add something only you know → 16.2 How much to roast → 7.3 Roast plan → 16.13 Seasons
- **Shop app:** 4.3 Roast more or less
- **Rule:** The forecast is an average of 8 weeks times the season, plus what the owner adds. It shows how wrong it has been.

#### 85. A batch lost too much weight

- **Website:** 16.10 Weigh a batch → 16.9 Roast log → 5.63 A batch lost too much
- **Shop app:** 4.4 Weigh a batch → 4.5 This batch lost too much → 4.14 Roast log → 4.20 One batch
- **Rule:** Two weights for each batch. Outside the usual band we say so the same hour.

#### 86. A regular stops coming

- **Website:** 15.7 Customers → 15.8 Write to a quiet regular → 5.68 From the roaster, to a regular
- **Rule:** Only own customers who allowed it. One message, then 90 days of silence. A customer who asks what the shop knows about them gets the answer from the shop, and 15.7 forgets them with one press.

#### 87. A receipt in the pocket

- **Website:** 17.3 A photo of a receipt → 17.2 Add a cost → 17.1 Where the money went → 17.4 Regular costs
- **Shop app:** 6.7 Photo of a receipt → 6.8 Is that right? → 6.9 What the month cost
- **Rule:** A computer reads the photo, the owner says yes. The same payment is never counted twice.

#### 88. Sales tax is due

- **Website:** 5.61 A tax date is near → 17.5 Sales tax, ready to file → 17.6 Sales tax, filed → 5.76 Sales tax, one more time
- **Rule:** We fill in the sheet line by line, orders from here included, and send the tax we set aside before it is due. The owner files. From $100,000 sold through us in Illinois we file the tax on our orders, and they leave the sheet.

#### 89. Income tax

- **Website:** 17.7 Put aside for income tax → 16.11 Will the money be enough?
- **Rule:** A share of what was kept, set by the accountant. Four dates a year.

#### 90. Once a year: one look, one form, one folder

- **Website:** 5.80 To the roastery: is this still right? → 9.9 Once a year: is this still right? → 5.31 Tax form ready → 17.8 For the accountant → 5.65 To the accountant: you are invited → 9.7 One person on the team → 15.2 The month → 5.62 Your month
- **Rule:** In January we ask whether name, address, bank and tax number are still right, because the law wants it. Without an answer in 20 days new orders wait. Then the tax form, and for the accountant one folder: profit and loss, costs with receipts, sales tax, what was on the shelf, and why the 1099-K is higher than the deposits.

#### 91. A number is missing, or there are no numbers yet

- **Website:** 5.71 A number is missing → 18.11 When a number is missing → 18.7 Upload a file → 18.10 Before the first review → 5.70 Your first review
- **Shop app:** 6.13 Numbers, before the first week → 6.6 One number is missing
- **Rule:** A gap is shown as a gap. After 4 weeks we say what is usual and start to look ahead.

#### 92. Where the numbers come from, and who sees them

- **Website:** 18.6 Where your numbers come from → 18.9 What to tell you, and when → 15.10 Your goal → 5.72 You let us look → 9.3 What Eight Blocks brings you
- **Rule:** Other roasteries: never. We: only after “Let Mike look”, until that evening, and every page is written down. Everything can be downloaded, also when leaving.


### You, the operator

#### 93. The morning round

- **Website:** 10.18 Admin sign-in → 10.1 Overview → 10.5 Problems and disputes → 10.6 Decide one problem → 10.4 Refund → 10.21 Questions from customers → 10.20 One customer
- **Rule:** Every tap that changes money or an account goes in a log nobody can edit.

#### 94. Wins a new roastery

Whom to call first.

- **Website:** 10.11 Listing activity: who to call next → 10.12 Sales email draft → 10.10 Check a claim, edit a listing → 10.23 Prepare a shop for an owner
- **Rule:** Start with the page that people look at most. Each email, call and visit is written down, so nobody hears the same thing twice.

#### 95. A new roastery, or a new claim

- **Website:** 10.9 Directory listings and claims → 10.10 Check a claim, edit a listing → 10.23 Prepare a shop for an owner → 10.7 Roasteries → 10.8 Approve or manage one roastery → 10.13 Fee plans and simulator → 5.27 Trial ending
- **Rule:** Check the license, look at the fee plan the shop signed, open the page. The first ten are early partners for 6 months, by themselves. During a visit: type it for them, they check and sign. Before a trial ends we write what changes.

#### 96. Problems, seen as a whole

- **Website:** 10.5 Problems and disputes → 10.6 Decide one problem → 10.24 Problems, the whole picture → 10.26 Answers, ready to send → 10.27 Boxes the mail lost
- **Rule:** Who paid, what went wrong, which roastery needs a call, which claims USPS still owes us.

#### 97. Something nobody should drink

- **Website:** 3.31 It could make someone ill → 10.25 Stop a batch, for safety → 5.58 Please do not drink it → 3.34 Please do not drink this one → 3.36 The same warning, for everybody
- **Rule:** Off sale by itself, phone rings, people told, a warning everybody can read for bags from the counter, health department informed.

#### 98. Money and disputes

- **Website:** 10.2 All orders → 10.3 One payment, two orders → 10.15 Money: payouts and the ledger → 10.5 Problems and disputes → 5.32 Card dispute
- **Rule:** A nightly check compares our books with Stripe. If they differ, payouts stop by themselves.

#### 99. Changes a rule: fees, discount, points, a new city

- **Website:** 10.13 Fee plans and simulator → 5.27 Trial ending → 6.7 Roastery agreement → 10.14 Discounts and points rules → 11.9 Terms → 10.16 Cities → 10.17 Staff access and change log
- **Rule:** Each change has a day on which it starts, and a try-out before it. A higher fee, a new agreement and new terms start 30 days after everybody was told. Orders that exist keep their old rule.

#### 100. Something breaks

- **Website:** 10.22 Switches for a bad day → 11.6 We are down → 10.17 Staff access and change log
- **Shop app:** 10.5 We are down → 10.4 A new version
- **Rule:** Orders, payments, payouts and messages can each be stopped alone. Pickups go on.

### Cafés and offices (version 1.2)

The rules behind these are in `WHOLESALE.md`.

#### 101. An office wants coffee

- **Website:** 13.9 Wholesale buyer: sign up → 4.1 Sign in → 13.11 Order sheet → 13.10 Roasters and prices → 13.8 Buyer menu, on a phone
- **Rule:** Name, address, how many people. The page suggests how much. What was typed waits in this tab while somebody signs in. The account of the business is open at once.

#### 102. Its first order at a roaster

- **Website:** 13.11 Order sheet → 13.20 One order → 13.4 Accounts → 13.16 One account
- **Rule:** It asks for the roaster's yes, once. No answer until orders close: the next roast, and one more email to the roaster. No answer for 7 days: it ends, and nothing is owed. After a yes an order is an order.

#### 103. The same bags every two weeks

- **Website:** 13.24 A regular order, new or changed → 13.12 Regular orders → 13.20 One order
- **Rule:** The next one is an order from the start. The day before orders close an email says what comes and what it costs. Skip, change, pause and stop until orders close. No roast fits: that turn does not come, and we say so.

#### 104. Coffee for an event

- **Website:** 13.13 Event order → 13.18 One order, for the shop → 13.20 One order
- **Rule:** Two cups a guest, and one bag without caffeine from the second on. The roaster hears of it a week before the roast, and answers yes, no, or yes with other bags.

#### 105. A roaster brings its cafés along

- **Website:** 13.15 How a shop supplies businesses → 13.5 Price list → 13.17 Add an account → 13.23 Asked to join a business → 13.16 One account
- **Rule:** 0%, for good. The café pays the roaster as today. If nobody of it ever signs in, the roaster types its orders in, and every email still comes. The same café typed in by two roasters becomes one business when somebody of it says so.

#### 106. The bags leave

- **Website:** 7.1 Today → 7.3 Roast plan → 13.6 Regular orders by week → 13.18 One order, for the shop
- **Shop app:** 3.17 Bags for a café
- **Rule:** “It went out” puts it on an invoice. Ten minutes long it can be taken back. A bag was wrong: the roaster takes money off, from this invoice or from the next one.

#### 107. The invoice

- **Website:** 13.14 Invoices → 13.21 One invoice → 13.7 Invoices of a shop → 13.19 One invoice, for the shop → 9.1 Payouts
- **Rule:** Ours comes on the first of the month, one for all roasters, and is paid by card or bank transfer. The roaster's own is paid to the roaster: “I sent it”, then “It arrived”. We pass on what was paid, less our share and the fee.

#### 108. Nobody pays

- **Website:** 13.7 Invoices of a shop → 10.28 Businesses that buy coffee → 10.1 Overview
- **Rule:** We remind after 3 and 10 days. An invoice of ours that is 14 days late stops new orders, and one of us calls. We do not pay the roaster for a business that does not pay. The bank takes a payment back: the invoice is open again, and so is the part of each roaster.

#### 109. Sells the coffee on

- **Website:** 13.22 Business details → 13.16 One account → 17.5 Sales tax
- **Rule:** No sales tax, but only while the roaster holds the resale certificate and has typed its day. It counts for three years. Until then the tax is on the invoice.

### Numbers that come in by themselves (version 1.2)

The rules behind these are in `NUMBERS.md`, part 3.

#### 110. Connects the store or the register

- **Website:** 18.6 Where your numbers come from → 18.13 Connect your Shopify store → 18.7 What is in the file → 15.1 The review
- **Rule:** For Shopify the shop makes a key in its own store, and we try it before we keep it. At Square the yes is given on Square's page. It counts for twenty minutes and only for the person who asked. The first orders wait for one look of the owner, and from then on everything comes in every hour. A new name waits for one word. Two sources for one place are refused.

#### 111. Shows us the bank

- **Website:** 18.6 Where your numbers come from → 17.9 What was this for? → 17.1 Where the money went
- **Rule:** We can look and never move money. What stands among the costs already is found and not counted twice. Each payee is asked once.

#### 112. A source stops

- **Website:** 5.83 A source has stopped → 18.6 Where your numbers come from
- **Rule:** One email, and the week says what is missing. “Connect again” brings everything since then. “Disconnect” gives the key back, and what came in stays.

### At the counter, and several hands (the app for roasteries)

#### 113. “I am here”

A bag is ready, and somebody stands in the shop.

- **Website:** 3.2 Order: ready for pickup → 3.44 At the counter: I am here → 7.24 Somebody is at the counter → 7.18 Handed over, with undo → 8.27 A sign for the place of pickup
- **App:** C.2 Ready, with the words of the shop → C.3 After “I am here” → C.4 Somebody has seen it → C.6 Handed over → C.11 Two orders at one shop
- **Shop app:** 2.2 Today, a pickup day → 3.4 Did they say this name? → 3.5 Handed over, with undo
- **Rule:** It rings once for all bags of one person, on the tablet at the counter first. If nobody taps for a minute, the phones of the team ring, too. A browser beside a tablet stays quiet. The first tap ends it everywhere.

#### 114. Nobody taps, nobody comes, or nobody is there

- **Website:** 3.44 At the counter: I am here → 7.24 Somebody is at the counter
- **App:** C.5 Nobody has tapped → C.12 Too early: the button comes back
- **Shop app:** 3.22 They are here, and nobody can find the bag
- **Rule:** The phone never says more than is true. After three minutes, or if no screen can ring: “Say your name”. “They cannot find it” rings again. One order rings three times in an hour. “I have my coffee” counts like a tap of the shop, and can be taken back for ten minutes. After twenty minutes the line is gone, and no name is kept overnight.

#### 115. A friend picks it up

- **Website:** 3.45 A friend picks it up → 5.37 Friend picks up → 3.46 The page of a friend who picks up → 7.10 Hand over: by name
- **App:** 5.13 Someone else picks it up → C.8 The page a friend gets
- **Rule:** The link shows the name, the code and the way, and nothing about the money. Then the friend has the button “I am here”, and the customer has not. It ends with the pickup, with a new link, or when the customer picks it up after all.

#### 116. The shop needs longer, and says when

- **Website:** 7.28 Bags are late: tell them when → 5.85 The shop needs longer → 3.47 The shop needs longer, and says when
- **App:** C.9 A new time
- **Shop app:** 2.12 The promised time has passed → 2.4 Nobody pressed the button
- **Rule:** Everybody hears the new hour at once. Until then nobody can take the money back, and from then on they can. Only an hour at which the door is open, today or on the next two days. “Later tonight” asks again at nine, and whoever says it twice is asked at nine from then on.

#### 117. Other hours on one day

The power is out, or it is December 24.

- **Website:** 8.26 Other hours on one day → 5.84 Other hours on the day of the pickup → 3.2 Order: ready for pickup
- **App:** C.10 The shop closes earlier today
- **Shop app:** 8.16 Other hours on one day, or closed
- **Rule:** Closes or opens at another hour, stays closed, or only has a sentence. Everybody on the shift can say it for today, the owner and a manager also for later days. Whoever could pick up on that day hears of it, and nobody loses their last day. What would be ready while the door is closed is ready at the same hour of the next open day, or an hour after the door opens (`readyWhenOpen`). Everybody who waits for it reads that hour, whoever orders into that roast from then on as well, and nobody counts as late before it. An order that a café fetches moves along. If the door is as it was, because it is closed on that day anyway, nobody hears anything.

#### 118. Somebody stands at a closed door

- **Website:** 3.21 The shop was closed → 7.25 Somebody stands at a closed door
- **App:** 5.12 The shop is closed
- **Shop app:** 2.14 Somebody stands at a closed door
- **Rule:** It rings, also outside of the quiet hours. “We open in 5 minutes” is on the customer’s screen a moment later. They can still choose another day, the mail for free, or the money, and the shop pays for that because the hours were its own. As soon as they have chosen, nobody stands there anymore: the notice leaves every phone of the team, and no tablet shows them (`goesElsewhere`).

#### 119. A ready bag is bought by somebody who stands in the shop

- **Website:** 7.24 Somebody is at the counter
- **Shop app:** 3.23 A ready bag was sold
- **Rule:** It has to be set aside within half an hour, or at the time that the checkout promised. “I am here” works for it at once. Whoever cancels it after that is not looked for anymore. If the rest of the order is still roasted, or it goes in a box, somebody takes it away from the others and keeps it, and the customer hears nothing yet.

#### 120. A name in other letters

- **Website:** 3.1 Order: waiting for the roast → 3.44 At the counter: I am here → 7.8 One order → 7.21 Stickers for the bags
- **App:** C.13 A name in other letters
- **Shop app:** 4.9 Stickers
- **Rule:** We ask once for one that the counter can read. It is the largest word on the sticker, stays for the next orders, and is on the label of a box, too. An insult in place of a name becomes the number of the order, and we look at it.

#### 121. A bag that belongs to nobody anymore

The money went back, another bag comes for it, or nobody came in fourteen days.

- **Website:** 7.27 Bags that belong to nobody anymore
- **Shop app:** 3.16 Nobody came for a bag
- **Rule:** It stands on Today until somebody has taken it off the shelf. A fresh one can be sold again, without the old name. A ready bag that was set aside for an order which is cancelled stands there, too. One of a stopped roast says so, and nobody can sell it again. If the shop has said “We mixed two bags up”, there is none to take off.

#### 122. The count before closing

- **Website:** 7.26 Before you close: is the shelf right?
- **Shop app:** 2.9 Before you close: is the shelf right?
- **Rule:** In the last hour before the door closes. A bag that is gone was handed over, and nobody pressed the button: then it counts now, with “by the count” in the history.

#### 123. Something is wrong with a bag at the counter

- **Website:** 7.29 Something is wrong with the bag → 7.8 One order → 5.17 The roaster cannot make it
- **Shop app:** 3.20 Something is wrong with the bag → 3.25 After the pickup
- **Rule:** Another bag was given, or there is none: then the customer chooses the next roast, another coffee or the money. “The bag is still here” takes a pickup back for fourteen days, and the customer reads why.

#### 124. A roast that is a day early, or without one coffee

- **Website:** 7.30 Roast it a day early → 8.11 Sold out → 7.5 After roasting
- **Shop app:** 4.11 The next roast → 5.3 Sold out → 4.6 All roasted?
- **Rule:** A day early closes the orders now, and the regular orders of that day come along. “Sold out for one roast” comes back by itself, as soon as orders for that roast are closed (`coffeeNow`) **(proposed)**. If “All roasted” or “Only some coffees” is pressed after midnight or later, the page asks for the day, because it stands on every bag and finds the people of a bad batch. Nobody guesses it. What is roasted already stays with its day: only the rest moves, goes into the next roast or is called off, with the bags of cafés and what the shop has typed for itself.

#### 125. A tablet that belongs to the shop

- **Website:** 9.10 Tablets and phones of the shop → 9.11 Add this iPad to the shop? → 10.8 Approve or manage one roastery
- **Shop app:** 12.1 Whose iPad is it? → 12.2 Add it with your phone → 12.3 Where will it be? → 12.4 Let it ring once → 8.10 The shop’s tablets → 8.14 Add a tablet
- **Rule:** It works as staff, and stays when somebody leaves. An owner or a manager lets it in with the code on its screen, and signs it out from afar. If the one at the counter is silent while the shop is open, the phones of the team ring instead, and the owner hears of it.

#### 126. “It is me”

Somebody wants to see more on the shop’s tablet than staff may.

- **Shop app:** 12.7 On the shop’s tablet: only what the shift needs → 8.15 Is it you, at the counter? → 12.8 Numbers on the shop’s tablet, for ten minutes → 12.17 Ana’s ten minutes
- **Rule:** A yes on their own phone, or six numbers by email. For ten minutes, and until the screen goes dark. What only a person may do, like a new price or a stopped batch, carries their name.

#### 127. The phones of the team

- **Website:** 9.4 Team and alerts → 9.10 Tablets and phones of the shop
- **Shop app:** 1.6 What should reach you → 2.8 What happened → 8.7 Alerts → 8.8 Notices are off
- **Rule:** Everybody chooses their own, and nobody has to. For somebody at the counter only those phones ring that were used in the shop on that day. From 9:00 pm to 6:00 am they are quiet, except for the counter, a bag to set aside, a stopped coffee, and what somebody asked for.

#### 128. One list for several hands

- **Website:** 7.3 Roast plan → 7.5 After roasting → 7.21 Stickers for the bags
- **Shop app:** 4.1 Roast plan of the day → 4.8 Pack, bag by bag → 4.4 Weigh a batch → 4.10 In the morning: put them on the shelf
- **Rule:** The ticks at the packing table, the order of the roast, what is weighed and what lies in the roaster are the same on every device. “On the shelf” waits two minutes before customers hear it, and early in the morning until 7:00.

#### 129. Green coffee arrives

- **Website:** 16.15 Green coffee arrived, for whoever unloads it → 16.4 Green coffee → 16.8 Green arrived → 16.6 One green coffee
- **Shop app:** 5.10 Green coffee → 5.12 Green arrived
- **Rule:** Whoever unloads it says what stands there, and sees no price. The owner hears that the price is missing. Until it is typed, the numbers use the last one. A delivery that was typed wrong can be corrected, and every number since then follows.

#### 130. A week that is not over

- **Website:** 15.13 This week so far
- **Shop app:** 6.1 Numbers, this week
- **Rule:** What we know until this minute, compared with the week before until the same minute. What comes only on Monday says so.

#### 131. A batch was weighed wrong

- **Website:** 16.10 Weigh a batch → 16.14 One batch of the roast log
- **Shop app:** 4.5 This batch lost too much → 4.20 One batch
- **Rule:** Until the evening everybody on the shift can weigh it again, after that only the owner and a manager. What stood there before stays readable. A batch that got away is not packed, and its beans count as lost.

#### 132. Boxes, and when the mail comes

- **Website:** 7.12 Shipping labels → 7.19 Labels printed
- **Shop app:** 3.10 Boxes to send → 3.24 What else a box can say
- **Rule:** We ask once when the mail comes. An hour before, whoever leads the shop hears if a box has no label. A label carries the day of the mail that takes the box. A box that should have left yesterday stands first.

#### 133. No signal in the shop

- **Shop app:** 10.1 No signal in the back room → 10.2 Two taps for one bag
- **Rule:** The shelf, the names, the plan and the packing list are on the device. Every tap keeps its own time, goes out by itself, and counts once. What nobody can answer for anymore, like a bag that two people handed over, is shown once.

#### 134. The order on the lock screen

- **App:** C.1 The order on the lock screen → C.7 I am coming today
- **Rule:** On the day on which a bag is ready, and on its last day. “I am here” and “Not today” work without opening the app. It leaves when the shop closes for the day. Without an account it works, too.

#### 135. A page of the website, in the app for roasteries

- **Shop app:** 8.9 A page of the website, in the app
- **Rule:** What has no page of its own there opens as it is on the website, signed in. The link works once and for one minute, and what it opened ends with the app’s own sign-in.
