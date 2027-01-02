# Jobs and messages

Written 2026-12-24, brought up to the code on 2026-12-25. What happens without anybody pressing a button, and every message we send. Numbers like 5.45 are pages of the website designs. All 80 emails of the design are in part 3. Emails 5.81 to 5.83 came with the code. What each one is called in the code stands at the end of part 3. Lines marked **(proposed)** wait for the product owner. The jobs stand in `packages/backend/src/worker.ts` (`JOBS`), the emails in `packages/backend/src/mail`, the alarms in `ring-alarm.ts`.

## 1. Rules for every job

1. A job can run late, twice, or after a restart, and nothing goes wrong. It asks “is this still so?” inside the transaction in which it changes something.
2. A job never decides by itself. It asks a function in `packages/core`: `applyAction`, `overdue`, `decideProblem`, `mayTakeOrders`, `missingToOpen`, `whoFiles`.
3. Times are those of the roastery (`roastery.timezone`). Deadlines are stored as a moment, not as “7 days”, so a change of a setting never shortens a promise somebody already has.
4. The worker (`apps/worker`) asks the table `job` which one is due, and one worker takes it at a time. Each one writes down when it was done. If a job is silent for twice its usual time, or fails three times in a row, we get an alarm. Who watches the worker itself stands outside: `/workerz` answers 503 when it has been silent for 15 minutes.
5. A job goes through its list with `oneByOne`. Each row has its own transaction, and one that is broken holds up nobody: it is written down on 10.30, and the job comes again in five minutes. Only a company that is silent three times in a row ends the round, because it is silent for the next one, too. `pnpm lint` finds a loop that does it another way.
6. A job for a fixed hour is asked often, because eight o’clock is another moment in each city. `idempotency_key` remembers that it was done for this city and day.
7. Not built: a job that finds far more rows than usual stops and asks us. So far every job is safe to run twice, and the deletions go by a date that the database itself compares.

## 2. The jobs

### Every few seconds to every hour

| Job | When | What it does | Who hears it | Why twice does no harm |
| --- | --- | --- | --- | --- |
| Send what waits | Every 2 seconds, and without a break while something waits | Takes rows of `outbox` that are due and sends them. If a service does not answer, it tries again after 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours. Then the row counts as stuck, and we get an alarm. Money never gives up: a refund or a payout is tried again every 12 hours, and we hear of it once a day **(proposed)**. Also things that wait on purpose: “Just roasted” and the points of an order go out after the 10 minutes in which a tap can be undone, and a call with a claim code comes when the owner wanted it (`listing_claim.call_at`) | The message itself | `message_sent.dedupe_key` is unique: the same message to the same person cannot be written twice |
| Close a roast | Every minute, for roasts whose order-by time is over | Orders become `scheduled`, the next roast opens. Ready bags are not part of it | The shop: 5.35, if somebody waits for this roast: an order from here, or a business. It says what stands on the roast plan, coffee by coffee, also of a set | Only orders that are still `placed` change |
| Payments in the air | Every minute | Somebody pressed “Pay” more than a minute ago, and no answer came: a line broke, or a server stopped. We ask Stripe how it stands. Paid: the order is placed. No: the checkout can be paid again. The bank still asks or thinks: it waits | Nobody. Their page is looking, too (2.12) | Only a checkout that is still open changes |
| Payments nobody finished | Every 5 minutes | A checkout that was started 30 minutes ago and is not paid is cancelled at Stripe and becomes `expired`. The $3.00 can be used again (`promo_redemption.given_back_at`). An open `postage_payment` becomes `failed`, so it can be tried again. An invoice of ours that somebody began to pay can change again (WHOLESALE.md, part 8). The bag on the phone stays as it is **(proposed: 30 minutes)** | Nobody | Only rows that are still `open` change. If Stripe says that it was paid after all, the webhook wins. If the bank of the customer is still at it, the row stays open, and we ask again |
| Bags to cut out | Every minute, ten at a time | A new picture of a coffee: the bag is cut out of a plain background, for the app. If there is none, the app shows a drawn bag ([0030](decisions/0030-every-coffee-has-a-color.md)) | Nobody | Each picture is tried once (`cut_tried`) |
| Did the shop press? | Every 10 minutes | Asks `overdue` (core) for every open order. 6:00 pm on the roast day without “All roasted”: ask the shop. The promised hour is over without “Ready” or a first scan: ask again, and the order page says so. 24 hours later the customer chooses: wait, or all the money back **(proposed)** | The shop: 5.79. The customer sees 3.43, and after 24 hours gets 5.38 with these two choices. We see it on 10.1 | Each question has its own key: roast and round |
| End of a hold | Every 10 minutes, after closing time on the last day (`holdUntil`, always an open day) | `ready` becomes `expired`, the money is released. The bag waits 7 more days. Nothing has to run after that: the rule counts the days itself | The shop: 5.78 | Only orders that are still `ready` change. Money is released once (`order_transfer.released_at`) |
| Open choices of customers | Every 10 minutes, for `order_choice.answer_by` | No answer means what `whenSilent` (core) says: a moved roast is fine; a coffee that cannot be made is refunded; a box that came back waits at the shop, or its money goes back if the shop has no counter; two more days after a closed door. A late box or bag is asked about once more after 4 days, with the days that it is late by then **(proposed)**. The second time the money goes back. For a roast that moves twice that is the law ([16 CFR 435.2](https://www.law.cornell.edu/cfr/text/16/435.2)) | The email of the step that follows | Writes `chosen` only where it is empty |
| Open questions to a shop | Every 10 minutes, for `shop_question.answer_by` | No answer in 24 hours means the customer is right (`no_answer`) | The customer: 5.22. The shop: 5.15 | Writes `answer` only where it is empty |
| Somebody asks for a page that has an owner | Every hour, for claims that wait | The owner did not answer in 3 days. “I work there” ends with a no. “I am the owner” goes to one of us, with the license (`nextClaimStep`) | Who asked, and we on 10.10 | Only claims that still wait |
| An email that came back | When the mail company tells us (`mailCameBack`) | The note “Their email does not work” stands at the order (7.8, 10.3), so somebody can say it at the counter. A full mailbox is not one of these. Whoever calls an email spam gets nothing anymore that they could switch off themselves. News about an order still go out | Nobody | `message_sent.bounced_at` is written once |
| A dispute at a bank | When Stripe tells us (`disputeNews`). We ask how it stands, so the order of the news does not matter | The bank takes the money back at once, with a fee. Both are booked from Stripe’s own list | The shop: 5.32. We, as something to look at. Again when the bank has decided | One row for each dispute, and only the difference is booked |
| Are we well? | Every 5 minutes | Looks at the queue, the jobs, how often a company we lean on was silent (`trouble`), and what our own programs could not do (`mistake`, 10.30). See part 4 | We | One key for each thing and hour |
| Where the boxes are | When the carrier tells us, and once an hour for boxes without news | First scan, late, delivered, on its way back. A box that is three days late opens a choice, as long as they still wait for what is in it. So does one that has been on its way back to the shop for 14 days **(proposed)**, and one that is back there without a word before. A label without a scan on the next morning is a case for “Did the shop press?” One that nobody has used for 21 days goes back when its order is over, because USPS gives money back for 30 days **(proposed)** | 5.7, 5.46, 5.47, 5.48 | `applyAction` refuses a step that already happened |
| Pauses | At 8:00 am | `roastery.paused_until` is today: orders are on again, and everybody who pressed “Tell me when they are back” hears it. A pause without a last day: we remind the owners after 3 days, counted from the last change (`paused_at`, `pause_changed_at`) | Customers who asked: 5.9. The shop: 5.29 once more, and a line in “What happened” | Only shops that are still paused change |
| People at the counter (`people_at_counters`) | Every minute | Somebody pressed “I am here”, and nobody has tapped for a minute: it rings on the phones, too. After three minutes the customer reads “Say your name”. After 45 minutes it is over ([0038](decisions/0038-i-am-here.md)) | The team, on phones and tablets | Each ring is written down, and rings once |
| Notices that are over (`notices_that_are_over`) | Every minute | What is not true anymore leaves the phones of the team: in the evening what says “today”, a tablet that is back, a roast that was done | Nobody hears it. It goes away | It is gone already |
| Orders on lock screens (`lock_screens`) | Every minute | An order comes to a lock screen on the first day on which the shop is open for half an hour more, changes at an hour (“closes at 3:00 pm”), and leaves when the shop closes ([0038](decisions/0038-i-am-here.md)) | The phone of the customer, without a sound | Each card holds what it shows, and the same again is not sent |
| Cards in wallets (`cards_in_wallets`) | Every 10 minutes | The hours on a card are over, so the next open day stands there. Every other change reaches the card at once: the bag is ready, a new time, other hours, handed over, cancelled, stopped ([0042](decisions/0042-a-pickup-in-the-wallet.md)) | The phone of the customer, without a sound | Each card holds a print of its words, and the same again is told to nobody |
| Widgets of the teams (`widgets_of_the_teams`) | Every minute | Something in a shop has changed, and a phone of its team has one of our widgets: we wake the app without a sound, and it writes the widget anew. At most once in 20 minutes for each phone, because an iPhone allows no more. So each widget says from when it is | The phone, without a sound | Each phone holds what it was told (`device.shop_stamp`) |
| Tablets that are dark (`tablets_that_are_dark`) | Every minute | A tablet of a shop has not asked us for five minutes while the shop is open. Never in the first quarter of an hour, and once a day | Owner and manager. Until it is back their phones ring | One key for each tablet and day |
| The shop for trying (`shop_for_trying`) | Every 10 minutes, once after midnight in its city | The made-up shop for the people at Apple and Google gets the orders of a new day, and everything that somebody changed in it is as it was ([0041](decisions/0041-a-made-up-shop-for-the-stores.md)). Without `APP_REVIEW_CODE` it does nothing | Nobody. No letter ever leaves it | The day stands at the shop (`sample_day`) |
| Labels before the mail (`labels_before_the_mail`) | Every 5 minutes | An hour before the mail comes, or before the shop closes if that is earlier, some boxes have no label. Not on Sundays and the holidays of USPS | Owner, manager, tablet | One key for each shop and day |
| Phones we would forget (`phones_we_would_forget`) | Daily | A phone of a team has not opened the app for 53 days. A week later we would forget it, and nobody would know that it hears nothing | This phone | It is marked as warned |
| A shop that gave notice (`shops_that_leave`, `finishLeaving`) | Nightly | The night after its last day new orders end, also those of a break that would have ended later. Each regular order there ends, and what the bank had set aside goes back. Each business account closes. Once every order is out, every invoice of ours to a business is paid and its money has gone: the page shows public facts again or goes away, and its pictures are deleted | Its regular customers: `regular_stopped`. Its businesses: `business_account`. The owners at the end: 5.40 | Looks only at shops that are not done, and what has ended does not end again |
| An invoice by email | When the mail company tells us (`letterNews`) | A letter to the shop’s address for invoices (17.3). Each PDF and photo in it is kept, read, and waits on the costs page for a yes. Logos in the text and other files are left out. Nothing in a letter is ever done, because anybody can write to that address | 5.81, only to somebody of the team who forgot the paper | One key for each letter, and one for each paper in it |
| Reports that wait | Every hour | No photo after 7 days, or no answer to our question: closed, and the customer can send it again until the 14 days are over **(proposed)**. A report or a question that waits for one of us longer than the hours we have named: an alarm, once on each working day | We | Only open reports change. One key for each day |

### Every night (between 1:00 and 5:00 am in the time zone of the market)

| Job | When | What it does | Who hears it | Why twice does no harm |
| --- | --- | --- | --- | --- |
| May each shop stay open? | Daily | `mayTakeOrders` (core): license (`licenseOf`: the one for retail, and 30 days more with the receipt of its renewal), agreement, the yearly question, bank. Sets `roastery.held_because`, or takes it away | The shop: 5.26 30 days and 7 days before, 5.33 on the day after, 5.77 on the first Friday with money waiting and a week later | Works out the state new each time |
| Open the shops of today | Daily, and at the hour the owner chose | `missingToOpen` (core) is asked once more. If something is missing, the shop stays closed and hears why. In one transaction it writes the fee plan that the owner signed, from this day until its last one (`lastDayOf`), and opens the shop. The database refuses a dearer plan (`opens_on_signed_plan`) | The shop: 5.20, or 5.43 if something is missing. Everybody who asked: 5.9 | `waitlist.notified_at` |
| Old ready bags | Daily | Ready bags leave the shop when the roast is older than `market.ready_sale_days` | Owner and manager, only as a line in “What happened” | Sets a number to zero |
| Invites that nobody opened | Daily | An invite works for a week (5.21). Whoever has sent it reads once that it is over | Owner, only as a line in “What happened” | One key for each invite |
| Their own stores | Daily, if switched on | Reads the public product list and writes the differences to `store_change`. After three nights without an answer it stops and says so on 8.20 | The shop: 5.69, only when something changed | One open row for each difference |
| Our books against Stripe | Daily, 10:00 UTC | Every entry that moves money at Stripe says what it is about (`journal_entry.ref`): their payment, our refund, our payout, their dispute. Each line of Stripe’s list of the day before is looked for in our books, and the other way round (`closeDay`, core). What Stripe took that day and what went to our own bank is booked with it. A refund that waits because Stripe was silent is not a difference. After a long silence it catches up day by day. A difference stops the payouts by itself (`send_payouts`) | We, by phone, in the daytime | One row for each day (`stripe_day`), in the same transaction |
| The tax rates of the towns | Daily, from June 1 and from December 1 on | Lists every town with an open shop that nobody has looked up since that day (`townsToLookUp`, core). One of us looks it up at the state and types it on 10.16: the same rate, or a new one with its first day. From that day on every page counts with it. A shop whose town changes reads it as one of its three things, because its register has to know it too | We, by email. If a town is still open five days before July 1 or January 1: an alarm | It only reads |
| What a box costs | Nightly, for shops whose prices are a week old. At once when a shop begins to ship or moves | Asks the label service for 1, 2, 3, 5, 10 and 20 pounds, to the middle of its market (`market.center_postal_code`): price and days (`shipping_estimate`). If it is silent, last week’s rows stay, and it asks again the next night | We, if a price moved by more than $1 | Writes the same rows again |
| Numbers of the shops | Daily, as `eb_numbers` | Green that has to be ordered, days when the bank gets low, tax dates 10 days before and on the last day | 5.60, 5.64, 5.61, 5.76 | One key for each lot, day or period |
| A set-up that stopped halfway | Daily | Nothing was changed on the page, the coffees or the papers for 3 days: one friendly email. Once more after 10 days, then never again **(proposed)** | The shop: 5.39 | One key for each shop and round |
| Bank disputes | Every morning, for `bank_dispute.respond_by` | A bank that hears nothing by its date gives the money to its customer. Our answer is still not sent 3 days before, and on the last day: an alarm | We, by email, on the last day by phone | It only reads |
| Tidy up | Daily | Deletes what has reached its last day (`KEEP_DAYS`, core). Each kind in a transaction of its own, so one that fails does not keep the others. See part 5 | Nobody | Deleting twice is deleting once |
| Shops nobody wanted | Daily | What we typed in after a visit (10.23) and nobody opened within 14 days of our email (`PREPARED_DAYS`) is deleted, with its photos and its license. The page in the directory stays as it is | Nobody. It stands on 10.10 | It is gone |
| Accounts that asked to be deleted | Daily | Most of it went the minute they asked (part 5). What is left are the name, email and address on orders that were still open. They go when the last order is over and its 14 days have passed | The customer: 5.23 | `account_deletion.done_at` |

### At a fixed hour (in the time zone of the roastery)

| Job | When | What it does | Who hears it | Why twice does no harm |
| --- | --- | --- | --- | --- |
| Tell the followers | 8:00 am on the last day to order. If orders close before noon, the morning before (`dayToTell`) | `roastToTell` (core): before each roast of a shop with one or two roast days, once a week from a shop with more. Many roast every weekday, and five emails a week is how people leave. Who follows this roastery, with an account or with only an email (1.12), has not switched it off and has not ordered from this roast yet | The customer: 5.10 | One key for each person and roast |
| Stopped roasts | 8:00 am | Who did not open the email gets it once more, the next day. After `batch_stop.choose_by` whoever said nothing gets the money back: seven days after a quality stop, the next day after a safety stop | The customer: 5.73 or 5.58 again, then 5.8 | Writes `choice` only where it is empty (`chosen_by = 'time'`) |
| Who waits for a coffee | 8:00 am | A coffee that is new at a roaster they follow (`product.published_at`, only if it is newer than the following), back, or what they had searched for in this city. A roaster that opened in the last days near them, for those who switched it on | The customer: 5.18, 5.9. Several in one email | `waitlist.notified_at`, and `told`: one row for each person and coffee |
| What the shelf says (App 1.0, decisions/0033) | 8:00 am, in the same round as the other news, so everybody hears one thing at most | What is at home is worked out when somebody looks: a day’s cups come off the oldest roast (`shelfNow`, with the pace from `daysPerBag`). No job counts at night. “Runs out in about 3 days”, only if nothing else is at home or on its way and a roast can arrive in time (`runsOut`). “At its best from today”, on the first good day or up to two days later, if other news went first. Not for a bag that is finished, frozen or given away | The customer, on the phone only, and only if they switched it on: `runs_out`, `at_its_best` | `told`: one row for each bag and notice. The roast it names counts as told, too |
| Pickup reminders | 8:00 am: day 3 for the shop, day 5 and the last day for the customer | Only for bags that are still `ready`, and about which nothing is open: no question to the customer, no report without an answer, no stopped roast (`SOMETHING_IS_OPEN`). Until then the hold does not end either | 5.6, 5.36. Whoever of the shop wants to: `pickups_wait` | One key for each order and day, for the shop one for each day |
| One question | 8:00 am, 7 days after the customer got the coffee. 7 days after a new bag arrived or a refund went out. If other news go first, up to 3 mornings later, then never | “Would you buy it again?” once for each person and coffee, the first time they have it. An order with three new coffees brings one email, and the page goes on with the next one. Whoever buys it again has answered. Somebody who reported a problem gets the other question instead, after the answer. Not after a stopped batch. The answer counts on the page (3.14, or `/orders/…/report/…/right`), not when it opens | 5.11, 5.67 | `told`: one row for each person and coffee, order and report |
| One email a day for shops | 6:15 pm | For owners and managers who switched it on (`new_orders_daily`). Everything that was paid since 6:15 pm of the day before. A day without an order brings none | 5.12 with other words | One key for each shop and day |
| A set-up that stopped, a plan that ends | 10:00 am | See “A set-up that stopped halfway” and “A trial or the time as an early partner ends” | 5.39, 5.27 | One key for each city and day |
| The week | Monday 7:00 am, as `eb_numbers` | Writes `weekly_review`. If a place has no number yet, it asks for it, and the review is written the moment the number is saved | 5.59, the first time 5.70, or 5.71 | One review for each week and edition |
| The month | First Monday of the month, 7:00 am | The same for the month before | 5.62 | One for each month |

### On a fixed day

| Job | When | What it does | Who hears it | Why twice does no harm |
| --- | --- | --- | --- | --- |
| Payouts | Wednesday, 6:00 am at the shop, for what was handed over or scanned from Monday to Sunday of the week before. So it is at the bank on Friday | Closes the statement, sends the money. A payout is never below zero: what is still owed waits for the next one. While we have stopped the payouts (`send_payouts`), one that is written down already waits as long as it takes, and leaves within 15 minutes after that | 5.13. If the bank sends it back: 5.34. If it has not left by Friday, 5:00 pm: `payout_late` | `payout_once`: one for each shop, kind, period and bank |
| Sales tax we set aside | The second Friday after a tax period, so before the 20th | A payout of its own (`payout.kind = 'sales_tax'`) | Same email, with the period | The same rule |
| How many looked | From the 1st of the month to the 15th, 8:00 am, twenty each morning. None while too many of our emails come back (part 4), and none to an address that sent one back | Views, clicks and questions of the month before, for listings with a public address that did not say stop (`email_off`). Also for a page that has an owner and takes no orders. A month in which nobody looked is no news | 5.14 | One for each listing and month |
| The $100,000 line | The 1st of the month | Adds up everything sold through us in the state in twelve months. From $80,000 on we hear about it, because the tax then changes hands **(proposed)** | We | It only reads |
| A trial or the time as an early partner ends, a fee goes up, or the agreement changes | 30 days before the first day | 5.27: the new rates, or what is different in the agreement, the first day, and that the old rate stays until the last order for whoever gives notice before it. An earlier day is refused by `firstDayOf` (core) and by the database. A new agreement is signed on 6.7; without that new orders wait from its first day | The shop | One for each shop and first day |
| Is this still right? | The first Monday of January, and daily for the ones without an answer | Asks every shop that takes orders about its name, address, phone, email, tax number, bank and license (`details_check`, 9.9). No answer in 10 days: once more. No answer in 10 more: new orders wait (`detailsStep`). The law asks this of marketplaces for shops with 200 orders and $5,000 in a year ([15 U.S.C. 45f](https://www.law.cornell.edu/uscode/text/15/45f)). We ask everybody, before the tax forms are made | The shop: 5.80, then 5.33 with other words | One row for each shop and year |
| Yearly tax form | The first working day of February, 10:00 am. By January 31 the form has to be there | Stripe makes the 1099-K where the law asks for one, and we put the yearly statement beside it. Who gets one says `tax_form_rule`: above $20,000 and 200 payments ([IRS](https://www.irs.gov/instructions/i1099k)), in Illinois above $1,000 and from 4 payments on ([35 ILCS 5/703A](https://www.ilga.gov/legislation/ilcs/documents/003500050K703A.htm)) | 5.31, to the owner and the accountant | One for each year |
| Lost boxes | Every morning, `carrier_claim` | From day 15 the claim can be sent, until day 60. We hear when it can be sent, and 10 days before it is too late | We, on 10.27 | One key for each claim and time |
| The holidays of the mail | Every week in December | Next year’s days without mail have to be typed in (`carrier_holiday`, 10.16) | We | One key for each week |
| Can we restore? | First Monday of each quarter | Restores the backup into an empty database and compares ten sums. By hand at first | We | It touches no real data |

### Later versions

| Job | When | What it does | Who hears it | Why twice does no harm |
| --- | --- | --- | --- | --- |
| News from a shop (1.1, `shop_words` in “one message a day”) | 8:00 am in the city, for what was written until then | To every follower with an account who wants news of new coffees and did not get it yet, for 7 days (`announcement.goes_out_on`). Sold out since: it is not sent | 5.18 with the words of the shop | `told`: one row for each person and piece of news |
| How shops stand (1.1, `how_shops_stand`) | 9:05 UTC every night | Counts the last 90 days of every shop anew and writes how it stands (`shop_standing`; `PROBLEMS.md`, part 8) | The shop, when a goal is missed, when it stands behind or is hidden, and when that is over. We, for one of the first ten shops | `counted_on`: one count a night. An email only when something changed |
| Regular orders: which roast is next (1.1, `regular_orders_plan`) | Every 10 minutes | Finds the roast for the next turn, again when a roast was moved or called off. It takes one on another day only when it knows all roasts that are closer (`knownUntil`), otherwise every four weeks would be every three. From 8:00 am two days before the day of the rhythm a turn without a roast is skipped. A pause that has an end is over 4 days before its first roast | “It did not come this time”, “It goes on” | `subscription_turn`: one for each regular order and day of its rhythm, and only one that waits (`subscription_turn_open_idx`) |
| Regular orders: the day before (1.1, `regular_orders`) | Every minute, for 8:00 am the day before the order-by time | Works out the exact amount like a checkout, asks the bank to set it aside, and says it. A card that does not work keeps the place until the order-by time | 5.50, 5.51 | The checkout of the turn is the key at Stripe, with the round: another card or another coffee is another round |
| Regular orders: the charge (1.1, in `close_roasts`) | At the order-by time, before the list of the shop is closed | Charges what was set aside, and it becomes an order. If Stripe is silent it tries for two hours, and only the list of this roast stays open so long. After that the list closes without it, the turn is skipped, and the money goes back to its owner untouched | 5.2, like every order | A turn is charged once: the order hangs on it (`subscription_turn_order_idx`) |
| Money that nobody wants anymore (1.1, message `let_go`) | At once | A turn was skipped, changed or stopped after the bank had set the money aside: it is free again | Nobody | Stripe answers the same again |
| Connected registers, stores and banks (1.2, `connected_sources`) | Every 10 minutes, each source once an hour. Right after “Connect” at once (message `pull`) | Brings the orders and payments since the last time (`NUMBERS.md`, part 3). No answer: again an hour later, and 18.6 says so. A shop that has left us: the keys go back | The shop, on 18.6, 17.1 and 18.8. The owners by 5.83 when we are not let in anymore | `connection.pulled_at` lets one ask at a time. `imported_order` and `bank_line`: the same number cannot come in twice |
| Points arrive (1.1) | Every minute | Orders that somebody has had for ten minutes: the points of the bags that were not refunded. And for a friend with the first coffee: those of both (1.2). A friend without an account gets them the minute after the first sign-in, up to a year later | Nobody, it stands on 12.1 | `orders.points_arrived_at`, `invite_use.sender_got_at` and `friend_got_at` |
| Points end (1.1) | Daily | 12 months after the last order. We write 30 days before | 5.52 | One key for each date |
| Points in the books (1.1) | Every night | What all points out there are worth, as a debt | Nobody | Only the difference is booked |
| Gifts without an address (1.2) | In `close_roasts`, when orders for the roast close. And every 10 minutes (`gifts_unanswered`) for `gift.give_up_at`, 14 days after paying | The bag moves to the next roast, and we ask once more. No such roast, or the 14 days are over: the giver gets all the money back | The friend: 5.53. The giver: “Min did not answer, so your money is back” | `orders.waits_for_address`, `gift.asked_again_at` |
| Businesses: the next bags (1.2, `business_orders`) | Every 10 minutes | Finds the roast for the next turn of a regular order, again when a roast was moved or called off. A first order that nobody answered moves to the next roast when orders close, and ends after 7 days. From 8:00 am the day before orders close the company hears what comes, and the price stands from then on. A month before a resale certificate runs out both sides hear it (`WHOLESALE.md`) | The company: “comes as always”, “moved”, “called off”, “no answer”, the certificate. The roaster: once more, that somebody waits, on the morning after, whether it went out, and the certificate | `wholesale_order_turn_idx`: one turn that waits for each regular order. `told_at` is written once |
| Businesses: invoices (1.2, `business_bills`) | Every hour, from 8:00 am on | On the first of a month the invoices of the month before go out. 3 and 10 days after the due day we remind. 14 days after it nothing new can be ordered while one of ours is open | The company. We, after 14 days | An invoice leaves the state “open” once. `reminders` counts what we have sent |

### What they are called in the code

The table `job` holds these names, with when each one ran last and what went wrong. A test compares this list with `JOBS`.

| Name | What it does |
| --- | --- |
| `close_roasts` | Close a roast, and the charge of regular orders |
| `regular_orders_plan` | Regular orders: which roast is next |
| `regular_orders` | Regular orders: the day before |
| `payments_nobody_finished` | Payments nobody finished |
| `payments_in_the_air` | Payments in the air |
| `bags_to_cut_out` | Bags to cut out |
| `did_the_shop_press` | Did the shop press? |
| `end_of_holds` | End of a hold |
| `open_choices` | Open choices of customers |
| `questions_to_shops` | Open questions to a shop |
| `pickup_reminders` | Pickup reminders |
| `stopped_roasts` | Stopped roasts |
| `late_boxes` | Where the boxes are |
| `reports_that_wait` | Reports that wait |
| `gifts_unanswered` | Gifts without an address |
| `business_orders` | Businesses: the next bags |
| `business_bills` | Businesses: invoices |
| `points_arrive` | Points arrive |
| `points_end` | Points end |
| `pauses` | Pauses |
| `test_orders` | Test orders of a shop go after a day |
| `tidy_up` | Tidy up, and old ready bags |
| `how_shops_stand` | How shops stand |
| `what_a_box_costs` | What a box costs |
| `what_we_have_to_do` | Lost boxes, the tax rates of the towns, the $100,000 line, the holidays of the mail: what one of us has to do, said once |
| `roasts_ahead` | The next four weeks of roasts exist |
| `their_own_stores` | Their own stores |
| `a_word_in_the_morning` | Tell the followers, who waits for a coffee, one question, news from a shop: one message for each person |
| `news_for_shops` | A set-up that stopped, a plan that ends, the yearly tax form |
| `orders_of_the_day` | One email a day for shops |
| `how_many_looked` | How many looked |
| `payouts` | Payouts, and the sales tax we set aside |
| `news_of_stripe` | Every hour: which events of the last day did not reach us? Stripe knows it (`events.list`, `delivery_success=false`). More than half an hour late: an alarm |
| `claims` | Somebody asks for a page that has an owner |
| `calls_to_shops` | The call with the numbers of a claim, when the shop opens (6.16) |
| `shops_that_open` | Open the shops of today |
| `who_may_sell` | May each shop stay open? |
| `is_this_still_right` | Is this still right? |
| `shops_that_leave` | Shops that gave notice: the last day, the last payout |
| `shops_nobody_wanted` | Shops nobody wanted |
| `numbers_of_the_week` | The week |
| `numbers_of_the_month` | The month |
| `numbers_of_the_day` | Numbers of the shops |
| `connected_sources` | Connected registers, stores and banks |
| `people_who_left` | Accounts that asked to be deleted |
| `points_in_the_books` | Points in the books |
| `our_books_and_theirs` | Our books against Stripe |
| `disputes_at_banks` | Bank disputes |
| `files_nobody_opened` | Files of a shop that nobody finished in 30 days, and papers whose time is over (part 5) |
| `are_we_well` | Are we well? |
| `people_at_counters` | People at the counter |
| `notices_that_are_over` | Notices that are over |
| `lock_screens` | Orders on lock screens |
| `cards_in_wallets` | Cards in wallets |
| `widgets_of_the_teams` | Widgets of the teams |
| `tablets_that_are_dark` | Tablets that are dark |
| `labels_before_the_mail` | Labels before the mail |
| `phones_we_would_forget` | Phones we would forget |
| `shop_for_trying` | The shop for trying |

## 3. Every message

All of them are emails first. A notice on the phone comes with the app, and only the ones named in the last column (App 0.8). The words of both are written in the same place (`packages/backend/src/mail`), from what is true when it is sent. Everything we told somebody with an account also stands in the list of notices in the app (App 2.7), with the receipt and the questions, about which no phone lights up. A notice names the day (“ready Wednesday from 10:00 am”), because many are read on the next morning, on the lock screen or in that list. “Today” only for what is over in the evening, and never “tomorrow” (`onDay`).

### To a customer: signing in and the account

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.1 | Sign-in code | Somebody asks for a code. Always answered the same way, with or without an account | No | – |
| 5.28 | Welcome | The first sign-in | Sent once. “Stop” is in it | – |
| 5.25 | New sign-in | A sign-in from a new device | No | – |
| – | A new passkey (`passkey_added`) | Somebody has saved a passkey for this account. At once, day or night, so that whoever did not do it hears of it | No | – |
| 5.44 | Email changed | The email was changed. Goes to the old address, with 7 days to take it back | No | – |
| 5.30 | Find my order | Somebody looks for an order with this email | No | – |
| 5.23 | Account deleted | The account is gone. The last email we send | No | – |

### To a customer: an order

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.2 | Receipt | Stripe says that the money is there. With order-by times and the link to the order | No | – |
| 5.45 | Order changed | Grind, name, pickup or shipping was changed. Also when a pickup is shipped after all, with the postage, or a box becomes a pickup, with the postage that goes back. Also when the shop closes for some days or changes its hours while a bag waits: the new last day | No | – |
| 5.37 | Friend picks up | Somebody else will pick it up. Goes to the friend | No | – |
| – | An answer to “I am here” (`opens_soon`, `not_here_yet`, `friend_at_closed_door`) | Somebody stands at the counter or at the door, and the shop has tapped. Only on the phone: whoever has no app has the page open that says the same | No | “Blue Door opens in 5 minutes”. “They looked for you” |
| 5.16 | Order cancelled | Cancelled in time | No | – |
| 5.38 | Roast moved | The roast moves. With other words: the shop is a day late and did not answer. The second time: “Say yes by Tuesday evening, or your money goes back” | No, it asks something | “New date from the roaster” |
| 5.17 | The roaster cannot make it | The shop cannot make it. With other words if it was made and is gone: “is not there anymore”. Two people of the shop who press the same send one letter | No, it asks something | “The roaster cannot make it” |
| 5.3 | Just roasted | 10 minutes after “All roasted”, so an undo comes first | No | “Just roasted” |
| 5.4 | Ready for pickup | “Ready” was pressed. Again after a longer hold, and after an undone hand-over with the words “That was a wrong tap” | No | “Ready to pick up” |
| 5.6 | Still waiting for you | Day 5 of the hold, 8:00 am | No | – |
| 5.36 | Last day for pickup | Last day, 8:00 am | No | “Last day to pick up” |
| – | A new time (`new_time`) | The shop needs longer, and says when it is ready. At once, because somebody may be on the way | No | “Ready at 1:00 pm, not at 10:00” |
| – | Other hours on one day (`other_hours`) | The shop closes earlier, opens later, stays closed or opens on an extra day, and a bag waits there on that day or would be ready then. It names the new hour of what is not ready yet. Again when that day is as usual after all. Nothing if the door is as it was | No | “Blue Door closes at 1:00 pm today” |
| – | The shop has moved (`shop_moved`) | Its address is another one, and a bag waits there, or comes from a roast that is still ahead | No | “Blue Door has moved” |
| 5.5 | Picked up, not you? | “Hand over” was pressed. It names the bags that they got, without one that was stopped | No | “Picked up” |
| 5.7 | Shipped | First scan by the carrier. It names the day if it goes out later than on that day. Not for a box that nobody waits for: “The first box comes all the same” goes instead | No | “On its way” |
| 5.47 | The box is late | The carrier moved the day. Not if they have another bag or their money for it, or if nobody should drink it | No | “Late” |
| 5.46 | Delivered | The carrier says delivered. In the morning it says that it was yesterday. If nobody should drink what is in it, that stands first | No | “Delivered” |
| 5.48 | The box came back | The carrier sends it back | No, it asks something | “Your box is going back” |
| 5.8 | Refund | A refund went out, all or part. Also if it could not be paid back to the card: we ask how they want it instead. And once more when one of us has paid it another way, with how | No | – |

### To a customer: a problem

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.41 | We got your report | A report waits for a person | No | – |
| 5.22 | Problem sorted | The report is solved. It says what to do with the first bag: keep it, throw it away, or that it stays in the shop | No | “An answer from us” |
| 5.66 | Your bag was found | The shop found the bag | No | “An answer from us” |
| 5.42 | We said no | We say no, with a way to ask again | No | “An answer from us” |
| 5.67 | One question after a problem | 7 days after a new bag arrived or a refund went out | Sent once | – |
| 5.58 | Please do not drink it | A batch is stopped for safety. At once, day or night. Again the next day if it was not opened. The money goes back the next day, unless they take a new bag. If the bag is still in the shop, it says that it stays there, and what to do if they have it already. For a gift it says whom to tell, and the friend gets a letter, too, if they have told us where it goes **(proposed)** | No | “Please do not drink this one” |
| 5.73 | From the roaster: this batch was not right | A batch is stopped for quality. Again the next day if it was not opened. If the bag is still in the shop, it says that it stays there | No, it asks something | “An answer from us” |
| – | The first box comes all the same (`left_all_the_same`) **(proposed)** | The mail had a box before the shop could keep it, although its roast is stopped, and they have read that it stays there or that another bag comes. At the first scan, at once. After a safety stop these are the words of 5.58, and a friend who has told us where it goes gets them, too | No | “The first box comes all the same”, or “Please do not drink this one” |
| – | It was a false alarm (`false_alarm`) **(proposed)** | One of us opens a coffee again that nobody should drink. At once, day or night, to everybody who had 5.58. It says that they can drink it, and that the money or the new bag comes all the same | No | “It was a false alarm” |

### To a customer: only because they asked

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.10 | Roast day, for followers | 8:00 am on the last day to order, for a roaster they follow. Two roasters of one morning stand in one email | Yes: Roast days | “Blue Door roasts Friday” |
| 5.11 | Would you buy it again? | 7 days after they first had a coffee. Once for each coffee | Yes: One question | – |
| 5.18 | Back in stock | A coffee is back that they asked about | Sent once. “Stop” is in it | – |
| 5.24 | Tell me when they open | They pressed “Tell me when” for a page without orders. Says what will come, with a button to forget it | Sent once | – |
| 5.9 | A roastery you asked about opened | That roastery opens | Sent once. “Stop” is in it | – |

### To a customer: later versions

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.52 | Points run out soon | 30 days before points end | Yes, in the email | – |
| – | Your points will be worth less (`points_change`) | We decided it on 10.14, at least 30 days before. Only to somebody who has some | No | – |
| – | Your points stay as they are (`points_stay`) | We took that back. Only to whoever had the letter | No | – |
| 5.49 | Regular order started | A regular order starts. With price, rhythm and how to stop, word for word what stood beside the button | No | – |
| 5.50 | Before a regular charge | 8:00 am the day before each charge, with the exact amount. A higher price from the next turn on stands in it, or that this is the last one because the shop leaves | No | “A regular order is about to charge” |
| 5.51 | The card did not work | The bank said no the day before. The bag is kept until the order-by time | No | – |
| – | It did not come this time (`regular_skipped`) | No card worked, sold out, no roast, a full roast, a break, or we were too late. Not when they skipped it themselves | No | – |
| – | It waits for you (`regular_waits`) | Three turns without a card, or the coffee is over, or the shop does not ship anymore or has closed its counter, and that is how they get it. Or it does not grind it like that anymore, or nobody mails to where they live now | No | – |
| – | It goes on (`regular_goes_on`) | A pause ends: four days before its first roast | No | – |
| – | It has stopped (`regular_stopped`) | They stopped it, the shop left, or we stopped the account | No | – |
| 5.68 | From the roaster, to a regular | A roaster writes to a regular who did not come back. At most once in 90 days, and never after a “no” | Yes, in the email | – |
| 5.53 | Somebody sent you coffee | Somebody has paid a gift and lets the friend say where it goes. Goes to that person. Once more when a roast went by (“Your coffee from Dana still waits”), and when the giver presses “Write to Min again”. It says no price and not the note | No. It is about this gift and nothing else, and says so | – |
| like 5.7 | The gift is on its way | USPS scans the box, and the friend has told us where it goes. A gift whose address the giver typed may be a surprise, so nobody hears it before. For a new bag: “Another bag from Dana is on its way” | No | – |
| like 5.45 | Min said where your gift goes | The first answer of the friend. Goes to the giver, without the street | No | – |
| like 5.45 | Our email to Min came back | The letter to the friend did not arrive. Goes to the giver, who gives us another email or the address | No | – |
| like 5.8 | Min did not answer, so your money is back | 14 days without an answer, or no roast is left | No | – |

### To a business that buys 5 lb bags (1.2)

They go to the email of the company, also when nobody of it has an account. All of them are about its own orders and invoices, so none can be switched off. None has a drawing; they use the page of 5.2 with other words (`packages/emails/src/wholesale.ts`).

| Message | When |
| --- | --- |
| Blue Door takes your orders here now, or: Sam wants you to order for Fullerton Studio (`business_invite`) | A roaster types a café in, or a colleague is asked. At once |
| Ordered, changed, or written down after a call (`business_ordered`) | They placed or changed an order, or the roaster typed one in. At once |
| Blue Door says yes, or no (`business_account`) | The roaster answers a new business, closes its account, opens it again, or has stopped selling here |
| Yes, yes with other bags, no, or no answer (`business_answer`) | An event, a sample, or a first order that nobody answered for 7 days |
| Another day (`business_moved`) | The roast was moved, the order went into the next one, or the door is closed on the day on which they wanted to fetch it |
| It does not come (`business_called_off`) | The roaster calls it off, or nothing of it can be roasted anymore. For a regular one the reason is named: sold out, a break, no roast, or the coffee is over, and then the regular order waits for another one |
| It is on its way (`business_out`) | Ten minutes after “It went out”, so a tap can be undone. Without a coffee whose roast was stopped in these minutes, and not at all if nothing else is in it |
| Your regular order is next (`business_soon`) | 8:00 am the day before orders close, with the price, and with the name of a coffee that is missing this time. “This is the last one”, when the roaster stops selling here before the next turn **(proposed)** |
| It did not come this time (`business_skipped`) | No roast fits a turn of the regular order, none of its coffees is on sale, or the roaster takes a break. If its coffees are over for good, once, and the regular order waits **(proposed)** |
| Do not serve this coffee, or: it is not as it should be (`business_stopped`) | The roaster stopped a roast that is in an order of theirs, at once, with the roaster's own words. If they have it, it comes off the bill by itself, and the letter says how much. If it was still in the shop, it says that it does not come (`WHOLESALE.md`, part 5) |
| It is fine after all (`business_fine_again`) **(proposed)** | The stop is taken back, by the roaster or by us, after they had heard of it. At once |
| Something came off (`business_taken_off`) | The roaster takes money off for a delivery |
| Your invoice, a reminder, it is paid, or the bank said no (`business_bill`) | The first of the month, 3 and 10 days late, when the roaster asks for it, and when the money is there |
| Your resale certificate runs out (`business_certificate_ends`) **(proposed)** | 30 days before, once, in one email for all of its roasters. Not when a new one is on its way |

To the roaster, for owners and managers:

| Message | When | Can it be switched off? |
| --- | --- | --- |
| Somebody wants to buy from you (`wholesale_asked`) | A new business orders, asks for an event, or for a sample. Once more when orders close without an answer | No, somebody waits |
| They do not need it anymore (`wholesale_not_any_more`) | An event or a sample was called off | No |
| A resale certificate to look at (`wholesale_certificate`) | A café has sent one | No |
| A resale certificate runs out (`wholesale_certificate_ends`) **(proposed)** | 30 days before, once. It says whether a new one is there already | No, sales tax is on their invoices from that day on |
| They say it is paid (`wholesale_money`) | A business pressed “I sent it” | No |
| Did it go out? (`wholesale_forgotten`) **(proposed)** | 10:00 am on the day after the coffee of a business should have left, and nobody pressed “It went out”. Once for each order, all of a shop in one email. It names the button that these bags have: “They have it” for what is fetched | No, it is about their money |

### To an owner: the page and the opening

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.19 | Code to claim a page | Somebody claims the page. Only to an address that was public before | No | – |
| 5.55 | Your page is yours | The proof holds, the page is theirs | No | – |
| 5.54 | To the owner: someone asks for your page | Somebody else asks for a page that has an owner | No | – |
| 5.56 | Prepared after a visit | We typed the shop in after a visit, and press “Send it”. Again when we send it once more | “Delete it now” is in it. Then what we typed is gone at once | – |
| 5.39 | Finish setting up | 3 days after the last step, and once more after 10 days. Then never again **(proposed)**. If only the day is missing, it says so | Stops by itself | – |
| 5.43 | Something to fix before you open | We looked, and something has to change. Or something was missing on the opening day | No | – |
| 5.20 | Your page is approved | The shop opens, with the fees it signed and their last day. With other words as soon as we have looked and said yes: the day it opens | No | – |
| 5.21 | Staff invite | An owner invites somebody. Works for 7 days, “Send again” makes a new one | No | – |
| 5.65 | To the accountant: you are invited | The same, for an accountant | No | – |
| 5.74 | Someone joined the team | Somebody joined the team. Goes to the owners | No | – |
| 5.75 | The roastery changes hands | The roastery gets a new owner. Goes to the old one, who confirms | No | – |
| 5.72 | You let us look | An owner let us look at the numbers. Goes to all owners | No | – |
| 5.40 | Listing removed | The page was taken down because they asked. Goes to whoever asked, or to the address we typed | No | – |

### To an owner: orders and money

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.12 | To the roastery: new order | An order is paid. Again when a pickup is shipped after all, when a box that came back goes out again, or when a new bag goes out that we pay for, with the words “New bag, we pay you its price”. An owner gets one for each order until they change it, a manager only if they switch it on. Staff is not asked, because the email says what the shop gets | Yes: each one, one email a day, or none | – |
| 5.35 | Before a roast | A roast closes, and an order from here or a business waits for it | No | – |
| – | Pickups are still waiting (`pickups_wait`) **(proposed)** | 8:00 am on the third day of a hold, one email for all bags that wait since the same day, with names and without amounts | Yes: Pickup waiting 3 days. On for owners and managers, off for staff until they want it | – |
| 5.79 | To the roastery: did you roast today? | 6:00 pm on the roast day without “All roasted”. Again when pickup starts, or the morning after a box should have left, with the words “Is it ready?” or “Did it leave?” | No | – |
| 5.78 | To the roastery: nobody came for a bag | A hold ended | No | – |
| 5.15 | To the roastery: a problem was reported | A customer reported something that concerns the shop. After a closed door it says that the customer chooses first. If somebody could get ill, it goes to everybody who works there, at once, and says first what to do with the bags of that roast | Yes: Problems. The page shows it anyway. Not if somebody could get ill | – |
| – | To the roastery: take a roast off the shelf (`do_not_hand_over`) **(proposed)** | One of us has stopped a roast. To everybody who works there, at once, day or night. Not after a report (5.15 says it), and not to a shop that stops its own | No | – |
| 5.57 | To the roastery: please answer | We need an answer in 24 hours | No | – |
| 5.29 | Orders paused | They paused their orders, or the break got another end (“Your break ends on Fri, Apr 23 now”). To all owners. Once more after 3 days, if the pause has no last day | No | – |
| 5.13 | To the roastery: weekly payout | A payout is on its way. The last ones of a roastery that was sold go to whoever had it before, and nobody else hears of them | No | – |
| 5.34 | Payout failed | The bank sent it back | No | – |
| 5.77 | To the roastery: your money is waiting | Money waits and there is no bank yet: first Friday, and a week later | No | – |
| 5.32 | Card dispute | A customer went to the bank. The shop has nothing to do | No | – |
| 5.26 | License runs out soon | 30 days and 7 days before the food license ends | No | – |
| 5.33 | License ran out, orders paused | The day after it ended. With other words: the yearly question has no answer, the new agreement is not signed, or we stopped them ourselves (10.8), with our reason | No | – |
| 5.80 | To the roastery: is this still right? | The first Monday of January. Again after 10 days without an answer | No | – |
| 5.27 | Trial ending | 30 days before a trial or the time as an early partner ends. With other words: a fee goes up or down (10.8, 10.13), a higher fee does not come after all, the agreement changes, with what is different, or that change is taken back (10.13) | No | – |
| 5.31 | Tax form ready | The first working day of February, if the law wants a form | No | – |
| 5.69 | Your own store changed | The own store changed. In the morning, only when something changed | Yes, with the nightly look | – |

### To an owner: the numbers

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.59 | Every Monday: your week | Monday 7:00 am, when everything is in | Yes: Monday review | – |
| 5.70 | Your first review | The first Monday | Sent once | – |
| 5.71 | A number is missing | Monday 7:00 am, when a place has no number | Yes: Monday review | – |
| 5.62 | Your month | First Monday of the month | Yes: Monday review | – |
| 5.61 | A tax date is near | 10 days before a tax date. The accountant, too, if they switch it on | Yes: Tax dates | – |
| 5.76 | Sales tax, one more time | On the last day, only if nothing is marked as filed | Yes: Tax dates | – |
| 5.60 | Time to order green | A green coffee has to be ordered within 7 days (1.1) | Yes: Order green | – |
| 5.63 | A batch lost too much | A batch lost much more than usual, in the same hour (1.1) | Yes: Batch loss | – |
| 5.81 | There was no invoice in your email | Somebody of the team wrote to the shop’s address for invoices, and no PDF or photo was in it. A stranger hears nothing | No, it answers them. Once a day | – |
| 5.64 | The bank gets low | A day in the next 6 weeks falls under the owner’s limit (1.1) | Yes: Bank gets low | – |
| 5.83 | A source has stopped | Shopify, Square or the bank does not let us in anymore, or whoever connected it left the team (1.2). Once, not every hour | Yes: Monday review | – |

### To the team of a shop

What the phones and the tablets of a team show, and the list “What happened” (roasters 2.8). Many lines stand beside an email of the tables above and come from the same name. Those with a star are no email: they are only on phones, on tablets and in that list. The words are in `packages/words/src/team-notices.ts`, who hears them is decided in `packages/core/src/team/who-rings.ts`, and what is true at that moment in `packages/backend/src/mail/team-mails.ts` and the files beside it ([0039](decisions/0039-the-phones-and-tablets-of-a-shop.md)).

A locked phone can be read by everybody who walks past. So no notice says an amount, an address or a note. No device hears about what was tapped on it. From 9:00 pm to 6:00 am, by the clock of the phone, only what has a star in the column “Sound” makes one.

| Name in the code | When | What it says | Sound | Who | Which of the ten lines switches it off |
| --- | --- | --- | --- | --- | --- |
| `somebody_is_here` ★ | “I am here” | Dana K. is at the counter | Rings ★ | The tablet. Phones where there is none, and after a minute without a tap | Somebody is here |
| – | “They cannot find it” | Sam O. is still at the counter | Rings ★ | The same | Somebody is here |
| – | “The shop is closed” | Ben F. stands at your door | Rings ★ | Owner, manager, tablet | Nobody can |
| `do_not_hand_over` ★ | A coffee is stopped | Do not hand over the April 20 Guji | Rings ★ | Everybody who works there. Not an accountant | Nobody can |
| `set_aside` ★ | A ready bag was sold. If the rest of the order is still roasted, or it goes in a box, somebody keeps it, and it says so | Set aside 1 Cerrado for Owen L. | Once ★ | The tablet, or phones where there is none | A ready bag was sold |
| `shop_question` | We need an answer | Is Theo’s bag still there? | Once | Whoever may answer | A question from us |
| `did_you_roast` | A button was not pressed | Did you roast today? 8 people wait for their coffee | Once | Owner, manager. If both are away, whoever weighed a batch that day | A forgotten button |
| `no_label_yet` ★ | An hour before the mail | 3 boxes have no label yet | Once | Owner, manager, tablet | A forgotten button |
| `tablet_is_silent` ★ | A tablet has not asked us for five minutes | The tablet at the counter is off | Once | Owner, manager | A forgotten button |
| `nobody_taps` ★ | Three people were there, and nobody tapped | Three people were here, and nobody tapped | Once | Owner, manager | A forgotten button |
| `closes_early` ★ | Somebody of the team closes earlier today | Jamie closes the shop at 1:00 pm today | Once | Owner, manager | Nobody can |
| `is_it_you` ★ | “It is me” on a tablet | Is it you, at the counter? | Once ★ | This person | Nobody can |
| `is_it_you_code` | “My phone is not here”. An email with six numbers | – | – | This person | Nobody can |
| `go_on_here` ★ | On a device of the shop: a page that wants a sign-in at another company. A file with amounts comes only by email | Go on here | Once | This person | Nobody can |
| `before_roast` | Orders close | Tuesday: 14 bags, 32.2 lb green | None | Owner, manager | The next roast |
| `shop_new_order` | An order is paid | New order: 2 bags of House Espresso | None | Whoever wants it | Each order |
| `wholesale_asked` | A café or an office would like to order | Fullerton Studio would like to order | Once | Owner, manager | Nobody can |
| `wholesale_forgotten` | “It went out” was not pressed | Did Café Luz get its bag? | None | Owner, manager | A forgotten button |
| `wholesale_certificate_ends` | A resale certificate runs out in a month | The resale certificate of Café Luz ends | None | Owner, manager | What happened |
| `shop_problem`, `box_back`, `nobody_came`, `pickups_wait`, `batch_lost` | Something happened to a bag, a box or a batch | Lena got the wrong grind. Grace’s box is back | None | Owner, manager | What happened |
| `something_changed` ★ | Somebody of the team changed something. Or something ended by itself: old ready bags, a pause, an invite | Jamie turned Guji off. 11 people heard: just roasted. The ready bags of Guji came off your page | Only in the list | Owner, manager. An invite: only the owner | – |
| `wrote_back` ★ | A customer answers a line of the shop | Lee wrote back | None | Owner, manager | What happened |
| `week_ready`, `month_ready` | Monday, 7:00 am, and once a month | Your week is ready. With three things to do | None | Owner, manager, and whoever may see it | The week |
| `order_green`, `tax_date`, `cash_low` | As the emails beside them | Order Guji by Thursday, May 6 | None | Owner, manager | Money and dates |
| `invoice_came` ★ | A letter to the address of the shop had a paper in it | An invoice came by email | None | Owner, manager | Money and dates |
| `payout_sent`, `payout_failed`, `tax_form_ready` | As the emails beside them | A payout is on its way | None | Owner, manager | Payouts |
| `someone_asks`, `joined_the_team`, `invite_wanted` | The team | Kim Nguyen asks to join. sam@example.com asks for a new invite | None | Owner | Nobody can |
| `license_ends`, `scorecard`, `fee_changes`, `orders_paused` | What would stop orders, or cost more. A changed fee opens “Our agreement”: what the shop pays today stands there, and what comes | Your food license ends on May 31. Your fees change on May 15 | None | Owner | Nobody can |
| `orders_held` | Orders are off | No new orders right now | Once | Owner, manager | Nobody can |
| `orders_go_on` | We let them go on | Orders are on again | None | Owner, manager | Nobody can |
| `labels_ready` | Labels work again | Your labels are there now | Once | The phones that were used today | Nobody can |
| `license_is_fine` ★, `shop_is_open`, `not_open_yet`, `both_sides_read`, `our_answer` | Our answers | You are open. Your new license is fine. We answered your question | None | Whoever asked, and the owner | Nobody can |
| `open_the_app_once` ★ | A week before we would forget a phone | Open the app once, or this phone hears nothing anymore | None | This phone | Nobody can |

### To a roastery that has not joined

| Page | Message | When | Can it be switched off? | On the phone |
| --- | --- | --- | --- | --- |
| 5.14 | To a listed roastery: monthly report | The 1st of the month: how many people looked | Yes, in the email. Also “remove my page” | – |

**Messages without a page of their own.** They use the page of another one with other words.

| Message | Looks like | When | Can it be switched off? |
| --- | --- | --- | --- |
| A new coffee at a roaster you follow | 5.18 | 8:00 am, the morning after it goes on sale. Several coffees in one email | Yes: New coffee |
| A new roaster near you | 5.9 | 8:00 am on the first day, within the miles of the market | Yes: Openings near you |
| They take orders again | 5.9 | 8:00 am on the day a pause ends, or when the owner turns orders on | Sent once |
| Is it ready? Did it leave? | 5.79 | The promised hour is over | No |
| The shop is late and did not answer | 5.38 | 24 hours after the promised hour | No |
| The hold is longer, because the shop closes | 5.45 | When the owner saves the days off | No |
| Sales tax is on its way to you | 5.13 | With the payout of the tax | No |
| The payment did not work after all, nothing was charged, the bag is still there | 5.30 | Their bank said no after “Pay” had given no answer (2.12). Ten minutes later, because the page may still be open, and only if they have not paid by then | No |
| A coffee you searched for is here now | 5.18 | Somebody adds it (1.18) | Sent once |
| The last roast of a coffee (8.2, 16.4) | 5.10 | No email of its own: the one about that roast says it, and the coffee stands first in it. A shop with more than two roast days writes once a week, and then about this roast (`isLastRoastOf`) | Yes: Roast days |
| A line from the shop about your order | 5.68 | The shop writes (7.14). Answers go through us | No |
| News from a shop, to its followers (1.1) | 5.18 | The owner sends it (13.2), two in 30 days at most (`two_a_month`) | Yes: New coffee |
| The receipt once more | 5.2 | Somebody asks for it (2.7, 3.5) | No |
| Is this address right? | 5.45 | The address check was silent while somebody typed it, and later found a mistake (FLOWS.md, part 6). Ten minutes after it was typed at the earliest, and once paid | No, it asks something |
| Your payout is late, and that is on us | 5.34 | Friday, 5:00 pm at the shop, and the money of the week has not left: we have stopped all payouts, or Stripe is silent (FLOWS.md, part 6). Once **(proposed)** | No |
| USPS measured your boxes | 5.15 | The third label within 30 days that cost more than it said, because the box was heavier or bigger. We carry the difference. Once in a month at most **(proposed)** | No |
| Your labels are there now | 5.79 | Labels did not work when somebody pressed “Print”, and came more than 5 minutes later (FLOWS.md, part 6). One letter for one press | No |
| Our answer to a question | 5.41 | We write back (10.21) | No |
| A copy of your data is ready | 5.30 | Within an hour. The link works for 7 days | No |
| To somebody who asked to join: the owner said no, or nothing | 5.42 | At once, or after 3 days (6.22) | No |
| To the new owner of a roastery: sign, and connect your bank | 5.21 | The old owner confirmed (5.75) | No |
| Your new name or address is on the page, or not | 5.20, 5.43 | We looked at the change (8.8) | No |
| Our terms or our privacy page change (11.9, 11.10) | 5.27 | 30 days before, to everybody with an account, with what is different (10.13). If we take it back: once more, to whoever had the first one | No |
| We open in your city | 5.9 | At once when a city goes live (10.16), to everybody who asked on 1.25 and whose place lies within its miles | Sent once |
| Your scorecard: a goal is missed, your coffees stand behind the others, new customers do not see them, or all is well again (1.1) | 5.15 | The morning after it changed (13.3), to owners and managers | No |
| We read both sides of a problem again | 5.82 | Within 2 working days (7.15) | No |
| Orders of the day | 5.12 | 6:15 pm, for whoever wants one email a day | Yes |
| Our answer to somebody without an account: a letter from the help page, or something wrong on a page | 5.41 | We write back (10.21, 10.10) | No |
| A code for the new address | 5.1 | Somebody changes the email of their account | No |
| To somebody who asked for a page: only the license can settle it now | 5.42 | The owner said no, or nothing (6.17) | No |
| Your license: we need another one | 5.43 | We could not read it, or it is not the right one | No |
| Your opening is set | 5.20 | We looked and said yes, before the day | No |
| You gave notice, and goodbye | 5.40 | The owner stops selling here (9.6), and again when the last payout is on its way, then with the way to their files if they asked for them | No |
| New orders again | 5.20 | We let them go on (10.8) | No |
| We stop working together, and we do not after all | 5.40 | We gave notice (10.8), with our reason and every date. And once more if we take it back | No |
| Your page is not yours anymore | 5.40 | Somebody had a page who should not, and it never sold anything (10.8). Goes to everybody of the team | No |
| To somebody who told us about a roastery | 5.18 | Its page is public, or why it is not (6.13, 10.9) | Sent once |
| The roastery has a new owner | 5.74 | The hand-over is done. Goes to both | No |
| Look at this | 5.59 | An owner sends one page of the numbers to somebody of the team | No |

**Only on the phone** (App 1.0): “Runs out in about 3 days” (`runs_out`) and “At its best from today” (`at_its_best`). “Remind me at 5:00 pm” and “Remind me Monday” are set on the phone itself. No server has to know.

**The phone and the email.** News about an order goes both ways: it is on until somebody switches it off on the phone, and the email comes in any case. The order on the lock screen has a switch of its own (App 8.17), because others can read it there. What only interests goes to the phone instead of the email, if a phone shows it: a roast day, a new coffee at a roaster they follow, news from a shop **(proposed)**. A coffee they had waited for is an email in any case, because we promised one. “Points and offers” is the letter about points that end. If Apple or Google does not answer, the email goes out. Nothing on a lock screen says an amount, an address or a note.

**Rules for every message**

- Nothing goes out between 9 pm and 7 am. The hours are a rule of the city (`market.notice_from_hour`, `notice_until_hour`, 10.16). It waits until the morning. Three kinds do not wait: an answer to something the person did in this minute (code, receipt, changed, cancelled), a safety stop, and an alarm to us.
- Besides the news about their own orders a customer gets at most one message a day. If two are due, the one with the nearer date goes first. The other waits a day, and is dropped if its date has passed.
- On a bad day one of us stops all emails (10.22). They stay in the outbox and leave when it is on again, and no alarm rings about them. Codes to sign in still go out, because without one nobody could switch it on again.
- One line in `message_sent` for each message and person, so a second try writes to nobody twice (`message_sent_once`).
- A message says what is true when it is sent, not when it was planned: the worker reads the order again. “Ready” is not sent for a bag that was picked up in the meantime.
- Every message that asks something has its answer as a button, and says what happens without an answer.
- One message does not wait in the outbox: the one to a quiet regular (15.8, 5.68, 1.1). The shop's own addresses are closed to our code, and who said “stop” is closed to the shop. So it leaves in the request itself, in the owner's name, and only after the database allowed it: a yes from this person, no stop, and nothing in the last 90 days (`regular_may_hear`). If the mail service does not answer, nothing is written and the page says so.
- An email that comes back (`message_sent.bounced_at`) is not tried again. For an order, the note “Their email does not work” stands on 7.8 and 10.3, so somebody can say it at the counter. A guest can correct the address right after paying (2.7) **(proposed: for 30 minutes, from the same browser)**.
- **Every message carries our postal address, and every one that sells something carries “Stop these emails”.** One tap, no account, no signing in, no question (4.12). It holds for good: the worker asks `email_off` before it sends, and only the person can take it back. The “Unsubscribe” button of Gmail and others does the same (`List-Unsubscribe`). The link never runs out. So wants the law, for mail to businesses too ([FTC](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)). Selling are: 5.9, 5.10, 5.11, 5.14, 5.18, 5.28, 5.52, 5.56, 5.68, and what looks like them.
- “Stop” on the monthly report of a shop that has not joined also ends our sales emails to it: the button “Draft email” goes away (10.11).
- An owner's amounts are never in the outbox. The Monday review is put together when it is sent.

### What they are called in the code

`message_sent.template` holds these names, so “I got no mail” is one search. A test compares both lists with the code: a new message needs its line here first.

| Page | Message | Name |
| --- | --- | --- |
| 5.1 | Sign-in code | `sign_in_code` |
| 5.2 | Receipt | `receipt` |
| 5.3 | Just roasted | `just_roasted` |
| 5.4 | Ready for pickup | `ready` |
| 5.5 | Picked up, not you? | `picked_up` |
| 5.6 | Still waiting for you | `still_waiting` |
| 5.7 | Shipped | `shipped` |
| 5.8 | Refund | `refund` |
| 5.9 | A roastery you asked about opened | `tell_who_asked` |
| 5.10 | Roast day, for followers | `roast_day` |
| 5.11 | Would you buy it again? | `buy_it_again` |
| 5.12 | To the roastery: new order | `shop_new_order` |
| 5.13 | To the roastery: weekly payout | `payout_sent` |
| 5.14 | To a listed roastery: monthly report | `how_many_looked` |
| 5.15 | To the roastery: a problem was reported | `shop_problem` |
| 5.16 | Order cancelled | `order_cancelled` |
| 5.17 | The roaster cannot make it | `cannot_make` |
| 5.18 | Back in stock | `coffee_news`, `shop_words` |
| 5.19 | Code to claim a page | `claim_code` |
| 5.20 | Your page is approved | `opening_is_set` |
| 5.21 | Staff invite | `team_invite` |
| 5.22 | Problem sorted | `problem_solved` |
| 5.23 | Account deleted | `account_deleted` |
| 5.24 | Tell me when they open | `tell_me_when` |
| 5.25 | New sign-in | `new_sign_in` |
| – | A new passkey | `passkey_added` |
| 5.26 | License runs out soon | `license_ends` |
| 5.27 | Trial ending | `fee_changes` |
| 5.28 | Welcome | `welcome` |
| 5.29 | Orders paused | `orders_paused` |
| 5.30 | Find my order | `find_order` |
| 5.31 | Tax form ready | `tax_form_ready` |
| 5.32 | Card dispute | `card_dispute` |
| 5.33 | License ran out, orders paused | `orders_held` |
| 5.34 | Payout failed | `payout_failed` |
| 5.35 | Before a roast | `before_roast` |
| 5.36 | Last day for pickup | `last_day` |
| 5.37 | Friend picks up | `friend_picks_up` |
| 5.38 | Roast moved | `roast_moved` |
| 5.39 | Finish setting up | `steps_left` |
| 5.40 | Listing removed | `page_removed` |
| 5.41 | We got your report | `report_got` |
| 5.42 | We said no | `claim_refused`, `said_no` |
| 5.43 | Something to fix before you open | `not_open_yet` |
| 5.44 | Email changed | `email_changed` |
| 5.45 | Order changed | `order_changed` |
| 5.46 | Delivered | `delivered` |
| 5.47 | The box is late, or it got lost on its way back | `box_late` |
| 5.48 | The box came back | `box_back` |
| 5.49 | Regular order started | `regular_started` |
| 5.50 | Before a regular charge | `regular_soon` |
| 5.51 | The card did not work | `regular_no_card` |
| 5.52 | Points run out soon | `points_end` |
| 5.53 | Somebody sent you coffee | `gift_ask` |
| 5.54 | To the owner: someone asks for your page | `someone_asks` |
| 5.55 | Your page is yours | `page_is_yours` |
| 5.56 | Prepared after a visit | `shop_is_prepared` |
| 5.57 | To the roastery: please answer | `shop_question` |
| 5.58 | Please do not drink it | `do_not_drink` |
| 5.59 | Every Monday: your week | `week_ready` |
| 5.60 | Time to order green | `order_green` |
| 5.61 | A tax date is near | `tax_date` |
| 5.62 | Your month | `month_ready` |
| 5.63 | A batch lost too much | `batch_lost` |
| 5.64 | The bank gets low | `cash_low` |
| 5.65 | To the accountant: you are invited | `team_invite` |
| 5.66 | Your bag was found | `bag_found` |
| 5.67 | One question after a problem | `was_it_all_right` |
| 5.68 | From the roaster, to a regular | `line_from_shop` |
| 5.69 | Your own store changed | `store_changed` |
| 5.70 | Your first review | `week_ready` |
| 5.71 | A number is missing | `number_missing` |
| 5.72 | You let us look | `you_let_us_look` |
| 5.73 | From the roaster: this batch was not right | `batch_not_right` |
| 5.74 | Someone joined the team | `joined_the_team` |
| 5.75 | The roastery changes hands | `hand_over_asked` |
| 5.76 | Sales tax, one more time | `tax_date` |
| 5.77 | To the roastery: your money is waiting | `money_waits` |
| 5.78 | To the roastery: nobody came for a bag | `nobody_came` |
| 5.79 | To the roastery: did you roast today? | `did_you_roast` |
| 5.80 | To the roastery: is this still right? | `still_right` |
| 5.81 | There was no invoice in your email | `no_paper_in_it` |
| 5.82 | To the roastery: we read both sides | `both_sides_read` |
| 5.83 | To the owner: a source has stopped | `source_stopped` |

| Without a page of its own | What it says |
| --- | --- |
| `not_ready` | The promised hour is over: wait, or the money back |
| `payout_late` | The money of the week has not left by Friday evening |
| `boxes_measured` | To the shop: its boxes are often heavier or bigger than their labels say |
| `labels_ready` | To the shop: the labels that did not come are there now |
| `not_paid` | The bank said no after they had left the page. Nothing was charged |
| `address_question` | Is this address right? To whoever typed it: the customer, or the friend who gets a gift |
| `gift_shipped` | To the friend: it is on its way |
| `gift_over` | To the giver: the friend did not answer, and the money is back |
| `gift_unreachable` | To the giver: our email to the friend came back |
| `our_answer` | We answered on their page (10.21) |
| `letter_answered` | Our answer to somebody without an account: a letter, or something wrong on a page (10.21, 10.10). Whoever told us about a page hears in any case when it is done: 6.23 says so |
| `scorecard` | A goal is missed, or all is well again (13.3) |
| `roaster_is_back` | They take orders again |
| `city_opens` | We open in your city |
| `copy_of_data` | A copy of your data is ready |
| `terms_change` | Our terms change in 30 days |
| `terms_stay` | They do not change after all |
| `claim_needs_license` | Only the license can settle whose page it is |
| `new_owner_invite` | To the new owner: sign, and connect your bank |
| `handed_over_roastery` | The roastery has a new owner |
| `shop_is_open` | The first morning of a shop |
| `license_refused` | We need another license |
| `notice_given` | You gave notice, with every date |
| `goodbye` | The last payout is on its way |
| `suggestion_answered` | A roastery that you told us about: its page is there, or why not |
| `change_answered` | A new name or address is on the page, or not |
| `notice_from_us` | We stop working together, with our reason |
| `notice_taken_back` | We do not, after all |
| `orders_go_on` | New orders again |
| `page_taken_back` | The page is not yours anymore |
| `roaster_near_you` | A new roaster near you |
| `orders_of_the_day` | Every order of the day in one email |
| `pickups_wait` | To the roastery: bags that nobody has picked up on the third day |
| `do_not_hand_over` | To the roastery: one of us has stopped a roast. Take it off the shelf |
| `left_all_the_same` | The first box comes all the same: the mail had it before the shop could keep it, and its roast is stopped |
| `false_alarm` | It was a false alarm: nothing was wrong with the roast that we had warned of |
| `fees_stay` | The new fee does not come |
| `agreement_changes` | A new agreement in 30 days |
| `agreement_stays` | It does not come after all |
| `look_at_this` | An owner sends a page of the numbers to the team |
| `points_change` | What a point is worth changes in 30 days |
| `points_stay` | It does not change after all |
| `regular_skipped` | The next one was skipped |
| `regular_waits` | It waits, and why |
| `regular_goes_on` | It goes on |
| `regular_stopped` | It has stopped, and why |
| `business_invite` | A roaster or a colleague asks you to order for a business |
| `business_ordered` | What a roaster typed in for you, or what you ordered |
| `business_account` | A roaster said yes, or closed the account |
| `business_answer` | Yes or no to a first order, an event or a sample |
| `business_moved` | Another roast day, or another day to fetch it |
| `business_called_off` | It does not come |
| `business_out` | It is on its way |
| `business_soon` | The regular order is in the next roast |
| `business_skipped` | The regular order skips this one |
| `business_stopped` | A roast in their order was stopped |
| `business_fine_again` | It is fine after all |
| `business_taken_off` | Money off for bags that were wrong |
| `business_bill` | An invoice, a reminder, or that it is paid |
| `business_certificate_ends` | Their resale certificate runs out in a month |
| `wholesale_asked` | To the roaster: a business wants to buy |
| `wholesale_not_any_more` | To the roaster: they called it off |
| `wholesale_certificate` | To the roaster: a resale certificate came |
| `wholesale_certificate_ends` | To the roaster: a resale certificate runs out in a month |
| `wholesale_money` | To the roaster: somebody says that it is paid |
| `wholesale_forgotten` | To the roaster: did it go out? |
| `new_email_code` | A code for the new address |
| `from_the_roaster` | The roaster writes to a quiet regular (15.8). The only one that does not wait in the outbox |
| `runs_out` | Only on the phone: the last coffee at home runs out, and a roast still fits |
| `at_its_best` | Only on the phone: a bag at home has rested long enough |
| `new_time` | The shop needs longer |
| `other_hours` | Other hours on one day |
| `shop_moved` | The shop has another address |
| `opens_soon` | Only on the phone: the door opens in five minutes |
| `not_here_yet` | Only on the phone: they looked, and nobody was there |
| `friend_at_closed_door` | Only on the phone: the friend stands at a closed door |
| `is_it_you_code` | Six numbers for a tablet of the shop |
| `invite_wanted` | To the owners: the link of an invite has ended, and somebody still wants to come in. Once a day at most |
| `go_on_here` | What does not open on a device of the shop: a page before a sign-in at another company, or a file with amounts |

## 4. What wakes us up

| Alarm | How | Within |
| --- | --- | --- |
| Something unsafe was reported (10.25) | The phone rings, day and night, and rings again after 5 minutes | At once |
| Payments fail: more than 3 in 10 minutes, or no webhook for an hour in the daytime | Phone, daytime | 15 minutes |
| The site or the API does not answer from outside | The phone rings, day and night | 5 minutes |
| Labels fail: more than 3 in 10 minutes. An email waits longer than 15 minutes | Phone, daytime | 15 minutes |
| Our books and Stripe differ | Phone, daytime. Payouts have already stopped | The same day |
| More than three times in ten minutes a company we lean on did not answer: payments, labels, email, sign-in | Phone, daytime | 15 minutes |
| Something of ours broke: a page, a call, a job or an email stopped where it should not. From a browser: once three of them say the same | Message, and a line on 10.1. Once for each fault, and again if it comes back after one of us called it fixed (10.30) | 5 minutes |
| More than ten of those in ten minutes | Phone, daytime | 5 minutes |
| Too many of our emails come back: three or more, and more than 2% in a week. From 4% on Resend [may stop all of them](https://resend.com/docs/knowledge-base/account-quotas-and-limits), the codes to sign in too | Phone, daytime | 5 minutes |
| Our plan at Resend is used up for the day or the month. What waits is tried every 15 minutes, and no try counts | Phone, daytime | At once |
| A message is stuck, or a job is silent | Email, and a line on 10.1 | An hour |
| A refund or a payout does not leave (`money_stuck`) | Phone, daytime, once a day, with what Stripe says | The same day |
| Apple believes our cards for the wallet only for 30 more days, and once more 7 days before (`wallet_ends`) | Email. In the last week by phone, daytime | The same day |
| A shop is late with an order | A line on 10.1 | The same day |
| A bank dispute has to be answered within 3 days | Email. On the last day by phone | The same day |
| A question or a report waits longer than the hours we have named (`answers_late`) | Message, once on each working day, with how many **(proposed)** | The same day |
| A claim, a license or an opening waits for one working day | A line on 10.1 | The next working day |
| Sales near $100,000 in twelve months | Email | A month |

The numbers in the first column are a start **(proposed)**. After the first month they are set to what is usual.

All of them go to the address in `ALARM_URL`, a pager service that rings a phone or sends a message. Three kinds (`ring-alarm.ts`): **now** rings day and night, **daytime** rings between 8 am and 9 pm where we live and otherwise waits for the morning, **quiet** is a message. The same thing rings once.

| Also | Kind |
| --- | --- |
| A claim, a license, an opening, a suggestion, a mistake on a page, a shop that lets us look at its numbers, a dispute: something to look at | Quiet |
| A concern about a roastery. Food safety: now | Quiet |
| Stripe’s news do not arrive: Stripe says that messages to us have not got through for more than half an hour | Daytime |
| Nobody looked up the sales tax of a town. From five days before the new rates on: daytime | Quiet |
| “Call Cedar & Sons Coffee”: one of the first ten shops of a city is two months under a goal of its scorecard (1.1) | Quiet |
| A dispute that nobody has answered, three days before the bank’s date. On the last day: daytime | Quiet |
| “A business has not paid for two weeks”: an invoice of ours. It cannot order until it is paid, so one of us calls first (1.2) | Daytime |
| “A bank took back the money for an invoice”: a transfer that was returned, or a card that is disputed (1.2) | Quiet |

## 5. What we keep, and for how long (proposed)

The lawyer reads this table together with the privacy policy (11.10). Every line here is in the policy, in plain words.

| What | Kept | Then |
| --- | --- | --- |
| Orders, refunds, payouts, ledger | 7 years. The accountant confirms the number | Name and address are taken out, and the link to the picture of the label. Amounts stay |
| That we asked, and what came back (`order_choice`, `details_check`, `roastery_agreement`) | As long as the order. For a shop: while it sells, and 3 years more. It is our proof | Deleted |
| Who said “Stop” (`email_off`) | For good. Not the address, only a fingerprint of it | Stays |
| Whom we have stopped (`account_stop`, 10.20) | Until we let them order again. When they delete their account, only a fingerprint of the address | Deleted with the account, if it was over before |
| What we typed in for a shop that did not want it (`prepared_shop`) | Until they say no, 14 days after our email at most | Deleted, with its files |
| Drafts of a checkout nobody paid | 30 days | Deleted, and the address with the last of them (`guests_without_a_trace`) |
| A regular order that was stopped, with the words somebody said yes to (`subscription`, 1.1) | 3 years. It is the proof of the yes | Deleted. With the account it goes at once |
| Test orders | 1 day | Deleted |
| Codes for signing in and claiming, and the key in a receipt’s link | Until they run out | Deleted the same night |
| “Tell me when” (`waitlist`) | Until the one email went out or somebody pressed “Stop”, 24 months at most | Deleted |
| Following with only an email (`roastery_follow`) | Until “Stop”, or until the shop leaves. With an account of that address it belongs to it, and still tells only of roast days until they switch on more | Deleted |
| News and messages of a shop (`announcement`, `regular_message`, 1.1) | 24 months. The limits of 30 and 90 days count them | Deleted |
| The address and the email of a friend who got a gift (1.2) | 90 days after the box arrived, or after the gift was over (`gift_addresses`) | Taken out of the order, except the state and the ZIP. The name and the note stay as long as the order has a name |
| A café or an office that never got a bag (1.2) | 24 months after it was opened or typed in (`quiet_businesses`) | Deleted, with its certificate |
| Cafés and offices, their orders and invoices (1.2) | 7 years after the last one, once nobody orders for them anymore (`old_businesses`) | Deleted. The amounts stay in our books, without a name |
| What we wrote to a bank in a dispute (`bank_dispute.evidence`) | As long as the order has a name | Taken out. That there was one, the amount and how it ended stay |
| Safety copies of the whole database (the history at Neon, `DEPLOY.md`, part 8) | 7 days. Set by hand at Neon, and the policy says the same number | Each change falls out of it by itself |
| Who came through whose link (`invite_use`, 1.2) | With the payment. It holds no name | Deleted with it. When the sender deletes the account, the link is gone at once, and the friend keeps what was promised |
| Keys that keep a call from counting twice (`idempotency_key`) | 30 days. “This was said already”: 400 days, longer than anything we say once a year | Deleted |
| What somebody has heard (`told`), so nobody hears it twice | 24 months. Not the address, only a fingerprint of it | Deleted |
| Limits against misuse (`call_count`) | 2 days. Not the address on the network, only a fingerprint that is another one every day | Deleted |
| How often a company did not answer (`trouble`) | 30 days | Deleted |
| What our own programs could not do (`mistake`): the pattern of the page, what the program said, the kind of browser. Never whom it hit | 30 days after the last time | Deleted |
| Invitations, hand-overs and requests to come in | 90 days after they are over | Deleted |
| A claim that led nowhere: the name and where the code went | 90 days | Taken out |
| Files of an import, as we read them | 30 days | Deleted |
| What a shop sent as a file with its numbers and never brought in (`business_file`) | 30 days | Deleted |
| Messages waiting and sent (`outbox`, `message_sent`) | 90 days. The address goes with the account | Deleted. That one was sent stays in the history of the order |
| Photos of a problem | 12 months after it is solved. A safety report: 7 years | Deleted |
| Questions to us | 24 months | Deleted |
| Who looked at a listing (`listing_event`) | 13 months, with a key that changes every day | Added up by day |
| License files | While the shop sells, and 3 years more | Deleted |
| Receipts and costs of an owner | 7 years (`receipt.keep_until`), or until the owner deletes them | Deleted |
| A deleted account | Gone at once: sign-ins, taste, shelf, notes, notices, follows, points, saved cards and addresses. If an order is still open, its name, email and address stay until 14 days after the last one, so that it arrives and a problem can be solved. Open is also: a report or a dispute at a bank without an answer, and money that went back in the last 14 days or did not arrive (`isNotOver`). A payment in another window ends first | Then they go too, and 5.23 is the last email. Order amounts stay, without a name |
| The phone number for a safety call (`problem_report.call_phone`, 3.31) | Until we have called | Taken out: the database refuses to close the report while it is there |
| A sign-in: device and city (Better Auth) | While it lasts, and 90 days more. 5.25 compares a new one with them | Deleted |
| The code made from a card and an address (`promo_redemption`) | 24 months after the order | Taken out. The first-order discount then goes by the account only |
| The phone that gets our notices (`device`): its address at Apple or Google, and nothing else about it | Until somebody signs out there, or 60 days without the app (`phones`) | Deleted |
| Who stood at a counter (`arrival`) | 1 day (`arrivals`). What stays is only a count for each shop and day: how often it rang, and how fast somebody answered (`arrival_day`) | Deleted |
| The link of a friend who picks up, and the address to which we sent it (`friend_pickup`) | It leads nowhere once the bag is picked up. 90 days after that (`invitations`) | Deleted |
| The order on a lock screen, and a phone that paid without an account (`live_order`, `guest_phone`) | 2 days after the order is over (`lock_screens`) | Deleted |
| A card in a wallet, and the iPhones that have it (`wallet_card`, `wallet_phone`) | 30 days after the order is over (`wallets`) | Deleted. The card stays on the phone until somebody throws it away, and says that it is over |
| “What happened”, for the team of a shop (`shop_note`) | 14 days (`shop_notes`) | Deleted |
| A tablet or a phone that belongs to a shop (`shop_device`) | Until somebody signs it out, and 3 days more, for what was tapped on it before. One that nobody let in: 3 days (`shop_devices`) | Deleted |
| A link from one of our apps into the website (`web_link`) | It works once, within a minute. 3 days (`shop_devices`) | Deleted |
| What we told somebody, as the app lists it (`notice`) | 90 days (`notices`). With the account it goes at once | Deleted |
| The customers a shop told us about (`own_customer`) | While the shop sells here, or until it deletes them | Deleted |
| What our servers write down: logs and error reports | 30 days, and never with a name, an email, an address or a key (ARCHITECTURE.md, “Logs and error reports”) | Deleted |
| What we did in the admin pages (`audit_log`) | 3 years | Deleted, by a function of the database that goes by its own clock. No code of ours can delete a line sooner |

## 6. Limits against misuse (proposed)

Counted by address on the network, by email and by account. Over the limit the answer is “Please wait a few minutes”, never a hint whether an account exists. The limit of a call stands with the call (`limit` in `packages/contracts`). The website says whose call it passes on, and proves with a key that it is the website (`WEB_KEY`); from anybody else we take only the address that the host has seen. A home with the newer kind of address (IPv6) has billions of them, so its first half counts as one (`oneVisitor`).

| What | Limit |
| --- | --- |
| Ask for a sign-in code | 5 an hour for one email, 20 an hour from one address |
| Type a code | 5 tries for one code |
| Ask for a claim code by email or phone | 3 a day for one listing, 5 a day for one person. Phone calls only from 8 am to 8 pm |
| Look for an order without an account | 5 an hour. The answer is always “If there is one, we sent it” |
| Pay: cards that were refused | 5 for one checkout, 10 an hour from one address. Then Stripe's own check |
| “Tell me when”, following, waitlists | 20 a day from one address. The first email says what will come, and has a button to forget it |
| The receipt once more | 3 a day for one payment |
| The letter to a friend who gets a gift | 3 a day for one gift, 8 in all |
| Look at the link of a friend (1.2) | 60 an hour from one address |
| Report a problem on a page, report a concern | 5 a day from one address. By phone: no limit |
| Write to us without an account, tell us about a roastery | 20 a day, 10 a day |
| Tell us that a page broke (the browser does it by itself) | 10 a day from one address, fewer than it takes to ring our phone |
| “Stop these emails” | None. It always works |
| Photos and files | 10 MB each, 6 for a report, only pictures and PDF, looked through before anybody opens them |
| An import of coffees | 3 an hour for one shop, 500 products each |
| Invoices by email | 10 papers from one letter, 40 a day for one shop. The rest is not taken |
| Businesses that one person orders for (1.2) | 10 |
| Colleagues asked to order for a business (1.2) | 20 a day, 20 people in one business |
| Cafés that a shop types in (1.2) | 60 a day |
| Everything else | 300 calls a minute from one address, 60 that change something |
