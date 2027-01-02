# Wholesale: businesses that buy 5 lb bags

Version 1.2, website 13.4 to 13.14 (drawn) and 13.15 to 13.24, 10.28 (added while building). Everything here is **(proposed)** unless it says otherwise: it is built this way, and the product owner has not confirmed the numbers. Each number stands in one place, a column of `market` or one constant in `packages/core/src/wholesale`, so another answer is a small change.

## 1. What it is, in plain words

A café or an office needs more coffee than a person at home, and always about the same. Today it sends its roaster a text every week, gets a bag, and gets a bill on paper. Here it opens **one account for its business**, orders 5 lb bags from any roaster near it, and never has to remember the next order.

Two very different kinds of business use it, and we treat them differently on purpose:

| | A business the roaster **brought along** | A business that **found the roaster here** |
|---|---|---|
| Example | Corner Table Cafe has bought from Blue Door for years | Fullerton Studio looked for coffee for its office and found Blue Door on our page |
| What we did for the roaster | Nothing but the tool | We brought a new customer |
| What we take | **0%, for good** | **10% of the coffee in the first 12 months, then 5%** |
| Who collects the money | The roaster, as today | We do, once a month, and pass it on |

*Commission* is our share of a sale. *Wholesale* means selling in large bags to a business, at a lower price per pound than at the counter.

**Why the first kind costs nothing.** The roaster would not bring its best customers to a place that takes a share of them. And it is principle 3: a roastery's own customers cost it nothing.

**To decide: the commission.** 10% then 5% is our proposal. It is less than the 25% that a first order in the shop costs, because a 5 lb bag leaves the roaster less per pound. It is a number of each city and can be changed on our page of the city (`market.wholesale_first_bps`, `wholesale_later_bps`, `wholesale_first_months`). A roaster says yes to the numbers once, and an account keeps those with which it was opened.

## 2. The words

| Word | What it means here | In the code |
|---|---|---|
| Business | The office, café, shop or restaurant that buys. Several people can order for it | `company` |
| Roaster | The shop that sells to it | `roastery`, its terms in `wholesale_shop` |
| Account | What one business and one roaster agreed on: prices, how it is paid, the certificate | `wholesale_account` |
| Price list | The coffees that a roaster sells in 5 lb bags, with one price for everybody | `wholesale_coffee` |
| Price of their own | One account pays less for one coffee. Or a blend that only one account gets | `wholesale_own_price`, `only_account_id` |
| Order | One roaster and one roast. A button for three roasters makes three orders | `wholesale_order` |
| Regular order | The same bags every 1, 2 or 4 weeks | `wholesale_regular` |
| Invoice | What has gone out and has to be paid | `wholesale_bill` |
| Credit | Something was wrong with a delivery, and money comes off | `wholesale_credit` |
| Resale certificate | A paper with which a café says: I sell this coffee on, so the tax is paid by my customers, not by me. In Illinois it is Form CRT-61 | `certificate_from` |

## 3. A roaster begins (13.4, 13.15, 13.5)

1. "Set it up" asks how bags get to a business: **we bring them** within so many miles, **we ship them** with USPS, **they pick them up**. At least one.
2. It asks who may come: businesses that find the shop here, and whether they may ask for a free sample.
3. It says what we take, and needs a yes. The yes is kept with its numbers and its day (`wholesale_shop.agreed_*`). When we change the numbers, a note asks for a new yes; until then the old ones count for new accounts, too.
4. Then the price list. Until a coffee has a price, nobody can order. "One-page price list, PDF" is for the counter of a café.

**The only way to somebody cannot be taken away.** A roaster that delivers less far, or does not ship anymore, reads the names of the accounts that nothing would reach then, and leaves a way for them or closes them first. Otherwise a regular order would end without a word.

**How a bag gets there** (`wayTo`): the first of the three that works for this address. Delivery is on the workday after the roast, a box leaves on the roast day, pickup is from the pickup day of the roast on. There is no postage in wholesale: a roaster that ships buys its own label, puts it into its price, and can type the tracking number.

## 4. A business begins (13.9 to 13.11, 13.23)

**Three ways in.**

1. It finds `/business`, types its name, how many people drink coffee, and its address, and signs in with a code by email. The account of the business is open at once; what waits for a yes is only the first order at each roaster.
2. It comes through the roaster's own link (`/business?with=blue-door`). Then it belongs to the roaster: 0% for good.
3. The roaster types it in (13.17). It gets an email in the roaster's name. If nobody ever signs in, everything still works: the roaster types orders in, and the business gets every email and every invoice.

**A good start** (`goodStart`): one cup per person and workday. A 5 lb bag makes 120 cups. Up to 6 people: one bag every four weeks. More: enough bags for two weeks.

**The first order at a roaster asks.** A roaster wants to know for whom it roasts 50 lb. It sees who they are, what they want, and says yes or no, once (13.16). After that an order is an order.

- Nobody answers until orders for the roast close: the order moves to the next roast, and the roaster gets one more email.
- Nobody answers for 7 days: it ends, and the business hears that. Nothing is owed (`ANSWER_DAYS`). Both pages say “did not answer in time” then, and not that somebody said no **(proposed)**.
- No: with a reason, if the roaster wants. The business can ask another roaster.

**A free sample** (13.10): one 12 oz bag, once from each roaster, if the roaster offers that. A yes to a sample is not a yes to an account.

**Two rows for one café.** Two roasters can type in the same café. Whoever signs in for it can say on the page of the second invitation that it is the business they order for already, and the two become one (`join`). This works only for a business in which nobody is yet.

## 5. Ordering (13.11, 13.20)

- One button for any number of roasters. It says the amount with sales tax, and that amount counts: if a price has changed meanwhile, the page shows the new one first.
- All coffees of one order are in one roast. Coffees of one roaster that are never roasted on the same day become two orders, and the page says so before.
- Changing and calling off are free until orders for the roast close. After that only the roaster can call it off, with a reason. A coffee that is in the order already keeps the price that its page says, and a new one costs what the list says today **(proposed)**.
- The most of one coffee is 200 bags. More is a call.
- "Same as last time" puts the last order into the sheet.

**Where an order stands** is decided by `businessOrderNow`, for both sides, every list and every letter. The same for a regular order (`businessRegularNow`) and an invoice (`invoiceNow`).

**Something happens to the roast.** It moves: the order goes along, and the business gets an email. It is called off, or a coffee is sold out for good: the order goes into the next roast that has all of its coffees. There is none: the order ends, and nothing is owed.

**A roast is stopped** (`PROBLEMS.md`, part 4) **(proposed)**. A café pours it all day, so it has to know first, and nobody pays for it (`stopForBusinesses`):

- **It is still in the shop:** nothing of the order leaves. Every list says “Keep it here”, “It went out” is refused, and nobody asks why it did not go out. As soon as people are told, the coffee is taken out of the order, and the rest goes as planned. If nothing is left in it, the order ends, and a regular one goes on with its next turn. The business reads “This coffee stays there”.
- **They have it:** the business reads “Please stop serving it now”, at once, day and night, and it stands at the top of the page of the order. All of it comes off the invoice by itself, off the next one if this one is paid already. The roaster does not have to think of it, because our letter has said it.
- “It is on its way to you” (ten minutes after the button) names only what may be served.
- If it is fine after all, what came off stays off, like with everybody else. Whoever serves it anyway talks with the roaster.
- **The day on the bag** is the day for which somebody has said “All roasted”, also when that was the evening before, or a day late (`wholesale_order_line.roasted_on`). By that day the stop finds them. If somebody says it only after the stop, they hear it in that moment.

## 6. Regular orders (13.12, 13.24)

- Every 1, 2 or 4 weeks, on a day on which all of its coffees are roasted.
- The next turn is an order from the start, so it can be seen, changed and skipped. "Skip next" calls it off, and the one after it stands there.
- **The day before orders close, at 8:00 am**, the business gets an email with what comes and what it costs. From then on the price stands. Without a word the coffee comes.
- Paused until a day, or for good until somebody says "Go on". Stopped: nothing comes anymore, and what is placed stays. One that is paused until a day says so, also if its coffee is over since then: another coffee does not end that pause.
- **One of two coffees is sold out:** the other one comes, and the email of the day before says which one is missing. It stays in the regular order, also when somebody changes the rest, and comes again by itself.
- **The coffee is over for good**, for the season or off the price list, and nothing else is in the order **(proposed)**: it waits, and one email says so (`isAllOver`). It goes on as soon as somebody picks another coffee. Before, the same email would have come with every turn.
- Only at roasters that have said yes.
- **Our invoice is two weeks late:** nobody begins or changes a regular order, and no next turn is planned. As soon as it is paid, the next one stands there.
- **The roaster takes a break**, or may not sell for a while: what was ordered before still goes out. A turn that falls into the break is left out, and the business hears it two days before (`business_skipped`). If the roaster is back before orders for a roast close, that turn comes (`isThereFor`). It goes on by itself.
- **The roaster stops selling here**: no turn is planned for a roast that closes after its last day. The page of the regular orders names that day from the start, and the email about the last turn says “This is the last one” **(proposed)**. The night after its last day every account closes, like with “Close this account” (13.16), and each business hears it. An account that only asked gets a no.

## 7. An event (13.13)

A business says the day and how many people come. We suggest: **two cups for each guest**, one bag without caffeine from the second bag on, and the last roast that arrives in time. The coffee is at most 10 days old on the day; among roasts of the same week one with a decaf wins.

- The roaster hears of it at least a week before the roast, and answers yes, no, or **yes with other bags**. The business reads what it gets and what it costs.
- Roasts are known four weeks ahead. For a day further away the page says from when on it can ask.
- A box leaves at least four days before the event.
- A yes to somebody new opens the account.

## 8. It goes out, and stands on an invoice (13.6, 13.18)

The list of a day shows what cafés and offices get, on **Today**, in the roast plan and in the week. Staff may press "It went out" (or "It is shipped", "They have it"), from the day of the roast on, or as soon as somebody has said that all of it is roasted. From that moment the order stands on an invoice, and never before.

- Ten minutes long it can be taken back, and nobody has heard of it. After that the business gets the email. If something came off its invoice meanwhile, it cannot be taken back anymore: the money would come off an invoice on which it never stood.
- **Nobody pressed it** **(proposed)**. Until somebody does, it stands on no invoice. So at 10:00 am on the next day the owners and managers get one email with all of these, and they stay on Today. We never put something on an invoice by ourselves, because nobody but the shop knows. The next turn of a regular order is planned meanwhile, as if it had gone out.
- Something was wrong: the roaster takes money off, with words that stand on the invoice. The sales tax and our share go along. If the invoice is paid already, it comes off the next ones, until nothing of it is left. An invoice of which nothing is left to pay is closed, and nobody is reminded of it.
- **Somebody is paying it right now** **(proposed)**. From the press on “Pay” until their bank has answered the invoice stands still, so nobody pays for something else than what stands on it: what comes off now comes off the next one, and an order on it cannot be taken back. Whoever leaves in front of the bank's question has half an hour. After that the payment has ended, and the invoice can change again. Two colleagues who press at the same moment make one payment.

## 9. Three ways to pay

| | Who sends the invoice | When | Due |
|---|---|---|---|
| **Here** (every account that found the roaster here) | We, one for all roasters together | On the 1st of the month | On the day it is sent |
| **Month** (own accounts) | The roaster, through us | On the 1st of the month | On the day it is sent |
| **Delivery** (own accounts) | The roaster, through us, one for each delivery | When it goes out | 1 to 90 days later, as the roaster says |

An own account may also pay "here". Then the roaster pays the card or bank fee and no commission.

**Our invoice** (13.14, 13.21) is paid by card or from a US bank account. A bank transfer takes about four workdays and costs much less: 0.8%, at most $5, against 2.9% + 30¢ for a card. That fee comes off what the roasters get, shared by amount. An invoice of the running month can be paid early; then it is closed, and what goes out later stands on a new one.

**An invoice of the roaster** is paid to the roaster, by check or transfer, as today. The business can press "I sent it"; the roaster presses "It arrived". We never touch that money.

**The roaster carries the risk.** We pass on what the business has paid. If it never pays, nothing comes, and the roaster has given away coffee. The agreement and the page of the invoice say so. *Why:* a marketplace that guarantees unpaid invoices is a bank, and would have to check every office like one.

**Late** (13.7, 13.19):

| Days late | What happens |
|---|---|
| 3 | We remind the business by ourselves |
| 10 | We remind it once more |
| any | The roaster can send a reminder, every three days at most |
| 14, only our invoices | New orders wait everywhere, an alarm rings here, and it stands on our overview. One of us calls (10.28) |

**The bank takes a payment back** (a dispute or a returned transfer): what the roasters got of it is taken back from their next payout, and the invoice is due again.

**An invoice that will never be paid**: the roaster takes the rest off, and it is closed as void. Its page says “Everything on it was taken off, so nothing is owed” **(proposed)**.

## 10. Sales tax and the certificate

- An office **drinks** the coffee. It pays sales tax, like anybody at the counter: 1.5% in Chicago, 2.5% in Evanston, by address (`NUMBERS.md`, section 6).
- A café **sells it on**. It pays none, but only while the roaster holds its resale certificate. Without that paper the state may ask the roaster for the tax. So until the roaster has looked at the certificate and typed its day, sales tax is on the invoice. What was ordered before that day and goes out after it has none.
- A certificate counts for three years (`CERTIFICATE_YEARS`). A new file waits for a look by each roaster; until then the old one still counts.
- 30 days before its end the café and the roaster hear about it, once (`CERTIFICATE_WARNING_DAYS`, **proposed**). Without a new one sales tax is on the invoice from the last day on, and both pages say so (`certificateNow`).
- The name of the form belongs to the state and stands in `sales_tax_rule.resale_form`.
- Who files the tax is decided as for every other order: we for invoices that we collect, if the city works that way, the roaster for its own (`orderTax`).

*To check with an accountant: whether an office invoice counts as a retail sale for the marketplace rules, and the certificate of a café that also has an office.*

## 11. Who may do what

| | Owner, manager | Staff | Accountant |
|---|---|---|---|
| Accounts, price list, terms, answers | yes | no | no |
| The week, one order, "It went out", "Take it back" | yes | yes | no |
| Invoices, print | yes | no | yes |
| Reminder, "It arrived", take off | yes | no | no |

On the side of the business everybody who orders for it may do everything. The last person cannot be removed, only add somebody first. Whoever deletes their own account and was the last one ends its regular orders; the business and its invoices stay, because its roasters need them for the tax.

## 12. In the numbers

What cafés and offices order here is counted by itself in the owner's numbers, in the place "wholesale", on the day it goes out. The page on which somebody types the week's wholesale asks only for what was **not** ordered here. Our share and the fees stand in the costs, and the sales-tax sheet lists each business (17.5).

## 13. Jobs, emails, alarms

They stand in `JOBS_AND_MESSAGES.md`. Everything goes to the address of the business, also when nobody of it has an account.

## 14. Tests that must stay green

`packages/core/src/wholesale/wholesale.test.ts` (sums and dates), `apps/stage/test/wholesale.test.ts` and `wholesale-around.test.ts` (every situation above over HTTP), `apps/e2e/tests/business.spec.ts` and `wholesale.spec.ts` (both sides on three screens).
