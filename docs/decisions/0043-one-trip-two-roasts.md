# 0043 One order with bags from two roasts

December 2026.

**Why.** “One trip” (Web 2.8) is what everybody gets who does not choose: one order with a bag from Tuesday's roast and one from Thursday's. The code asked such an order about its roast, and not its bags. “Everything is roasted” on Tuesday marked Thursday's bag, too, and the customer read “Just roasted” two days early. A roast that moved took the bag of the other roast along. A break could take away a day whose only bag stood in such an order.

**What.** Each bag knows its own roast (`order_item.roast_id`). The day of the order is that of the last roast that still has to make a bag, and changes end with the first one that closes. The rules stand in one place: `packages/core/src/use-cases/orders/one-trip.ts`.

- **“Everything is roasted”** marks the bags of this roast. The customer hears it once, when the last bag is done.
- **Undo** takes back what the tap of the last ten minutes has said (`order_item.said_roasted_at`), also after “Only some of it”. The bag from Tuesday stays roasted.
- **A roast moves:** only the bags in it. If the day of the order stays, nobody is asked, and nobody is counted in “tell 4 people”.
- **A roast is called off:** the question is about its bag. If the money goes back for it, the rest goes on with its own day. If all of the rest is roasted, it stands on the list for the shelf.
- **Two questions at once:** only one can be open. The one about the bag comes after the one about the day.
- **“Did you roast?”** asks about the first roast that nobody has confirmed.
- **At the packing table** the bag is packed on Tuesday, and its card says “The rest is roasted on Thursday”.

**We also looked at**

- *Two orders for two days, always.* Then somebody comes twice, or the shop has to know which two belong together. “Two trips” does that for whoever wants it.
- *A table of its own for what an order still waits for.* The bags say it already.

**What follows.** Whoever writes something about a roast asks the bags (`madeIn`, `awaitedOn`), and whoever writes a day on an order asks `roastedOnOf`. `apps/stage/test/two-roasts.test.ts` walks through all of it.
