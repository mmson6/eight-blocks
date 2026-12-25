# 0003 How money moves at Stripe

December 2026. Accepted. To be confirmed in the sandbox: a kept card with a confirmation token.

**What.**

- The customer pays us. Whole payment to our account, one payment for a bag from several roasters.
- The browser sends a confirmation token, never a card. The server looks at the card behind it first: the $3.00 of a first order are for one card once. Then it creates and confirms the payment ([Stripe](https://docs.stripe.com/payments/finalize-payments-on-the-server)). If the total is another one than the customer saw, nothing is charged and the page asks.
- An order is a draft until the webhook says it is paid. We ask Stripe how a payment stands instead of trusting the order in which news arrive.
- A shop has an account of the kind “recipient” (Accounts v2) with Stripe’s own form inside our page, the Express dashboard, and payouts that we start.
- One transfer for each payout, not one for each order. It leaves on Wednesday at 6:00 am at the shop, so the money is at the bank on Friday.
- Kept cards hang on a customer at Stripe that has no name and no email. We store its id and nothing about the card.
- The rate for cards is a setting of the market, because it stands in our fees.

**Why.** One transfer for each payout means that the statement of a shop is the deposit to the cent, and that a refund before the payout costs nobody a transfer back.

**We also looked at** destination charges and separate transfers for each order (a bag from two shops needs two, and a refund after the transfer needs a reversal), and at letting Stripe pay out by its own schedule (the week of the statement would not be the week of the deposit).

**What follows.** `STRIPE_WEBHOOK_SECRET` can hold several secrets: for our account, for the accounts of the shops, and for Stripe’s short messages.
