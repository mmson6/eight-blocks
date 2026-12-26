# 0019 Money set aside the day before

December 2026. Accepted.

**What.** A regular order charges a card without its owner. At 8:00 am the day before orders for a roast close we work out the exact amount, ask the bank to set it aside, and write it to the owner. When orders close we take it, and only then is it an order. The card is kept for this at Stripe with the first payment, and the page says so. There is no box “Save for next time” beside it.

**Why.** Three people need something at three times. The customer wants a day to skip it or to change it, and to know the amount. The shop wants a list that is complete the minute orders close, because it weighs green coffee from that list. And a card that does not work has to be found while another one can still help. A charge at the order-by time gives the shop a list with holes. A charge the day before takes money that goes back when somebody skips, with a refund that takes days and a fee that nobody returns. Money that is set aside is free again within minutes, and costs nothing.

**We also looked at** Stripe Billing with its subscriptions (it charges on a day of the month, and we need the hour at which a roast closes, a roast that moves, and a price that comes from the shop; it also takes a share of every charge), at charging everything at the first payment, and at a reminder without asking the bank.

**What follows.**

- A bank keeps money ready for a few days only: with Visa 4 days and 18 hours when the owner is not there, otherwise 7 days ([Stripe](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method)). From 8:00 am to the order-by time of the next day it is less than two.
- A roast that is moved after we said the amount: the turn follows it, and the bank is asked again if the day is another one.
- If Stripe is silent when orders close, we try for two hours. After that the shop has begun to roast, and nobody gets a surprise: the turn is skipped, and we say that it was our mistake.
- The amount on the button counts. A price that rises in the same minute is refused with the new amount, and never taken.
- Whoever keeps a card for a regular order cannot remove it before another one stands there. The same for its address.
- Not tried with the real Stripe yet: the hold without its owner, and a card that is kept with a first payment. Both are on the list for the sandbox (`NEEDS_MIKE.md`).
