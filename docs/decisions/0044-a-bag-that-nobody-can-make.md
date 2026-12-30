# 0044 A bag that nobody can make is in no roast

December 2026.

**Why.** “We cannot roast the Rwanda” asks its customers what they want instead, and that can take a day. Until then the bag still stood in the roast: it was on the list for the roaster, people could go on ordering the coffee for that day, and “Everything is roasted” marked it, so that somebody who was asked in the morning read “Just roasted” at noon. When anything else happened to the order meanwhile (picked up, sent, a new time), the question was closed, and the money for that bag stayed with us. And whoever had bought a ready bag that was not there could not choose the next roast, because the rules knew only the money for it.

**What.** From the moment of the question until the answer the bag is in no roast and has no day (`isAsked` in `one-trip.ts`). `askWhatInstead` is the only place that asks.

- **The roast goes on without it.** The other bags of the order are roasted and packed. Their card says “We have asked them about the rest”. The shop is not asked “Did you roast?” because of it, and the order is not late.
- **Nobody can order this coffee for this roast any more**, also while orders are still open. Regular orders skip the turn. It is the same as “Sold out for this roast” (roasters 5.3).
- **The question stays open until it is answered.** If the customer comes for the rest before that, or the rest goes in the mail, the money for the missing bag goes back at once (`withoutTheMissing`), as it would without an answer.
- **Two coffees that do not work out, one after the other:** one question for both.
- **After “the money”** the order goes on with what is left, and stands on the list for the shelf if all of that is roasted.
- **The page, the app and the email name the coffee** that it is about, and say that the rest comes as planned.
- **A ready bag that was sold, and there is none** (roasters 3.23) goes the same way. The count of that size goes to zero, so nobody buys the next one that is not there. The same for two people who pay for the last bag in the same minute.

**We also looked at**

- *A mark on the bag, and the bag stays in the roast.* Then every list has to ask for the mark, and the next list forgets it.

**What follows.** A line of an order without a roast and without a day is one that waits for an answer. `apps/stage/test/missing-bag.test.ts` walks through all of it.
