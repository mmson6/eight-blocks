# 0004 Payouts come from the books, and the books are compared every night

December 2026. Accepted.

**What.** Every movement of money is an entry whose lines sum to zero, written with the change it belongs to. A payout pays the lines that are open for this shop and marks them (`posting.payout_id`). Nothing is worked out a second time. Every entry that moves money at Stripe says what it is about (`journal_entry.ref`), and every night each line of Stripe’s list is looked for in our books and the other way round. A difference stops the payouts by itself.

**Why.** A sum that is worked out in two places is wrong in one of them some day. The books are the only place that knows about refunds, labels, new bags and corrections at once.

**We also looked at** adding up orders for each payout (the plan until December), and comparing only the balance once a day (it says that something is wrong, not what).

**What follows.** The sales tax we set aside for a shop leaves on the second Friday after its tax period. A shop that owes us something gets less next time, never a bill below zero. The last payout of a shop that leaves waits two weeks longer.
