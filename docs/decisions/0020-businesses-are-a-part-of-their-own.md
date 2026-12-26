# 0020 Businesses are a part of their own

December 2026. Accepted.

**What.** Orders of cafés and offices have their own tables (`company`, `wholesale_*`), their own use cases and their own part of the API. They do not go into `orders` and `checkout`.

**Why.** Almost nothing that holds for an order in the shop holds here. Nobody pays before the roast; the money comes weeks later, one invoice for many orders and many roasters. The buyer is several people. The first order needs a yes. A bag weighs 5 lb and never stands in the shop. Our share goes by who brought the business, not by first and repeat orders. The states of an order in the shop (`applyAction`) would each have needed an exception, and every number that counts orders, too.

**What else we looked at.**

- *A flag on `orders`.* Every query that counts customers, bags, reports, points or commissions would have to remember it. One that forgets is a wrong number that nobody notices.
- *A shop system for wholesale from somebody else.* It would know neither our roasts nor our books, and the roaster would type everything twice.

**What follows.**

- What both share is shared on purpose, by its function: roasts and their days, coffees, `orderTax`, the ledger, payouts, messages, the owner's numbers.
- A page that says “everything we roast for” has to ask both: the roast plan, a stopped batch, a roast that moves, “what goes to the tax office”. `wholesale-around.test.ts` holds these places.
- An own account of a roaster pays the roaster. That money is in no ledger of ours, only in the roaster's numbers.
- We pass on what was paid and nothing more. We do not lend.
