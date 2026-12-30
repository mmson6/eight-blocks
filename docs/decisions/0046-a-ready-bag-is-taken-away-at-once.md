# 0046 A ready bag that was sold is taken away at once

December 2026.

**Why.** A ready bag stands with those that anybody at the counter can buy. When somebody buys it here, a phone or the tablet in the shop says “Set it aside”. It said so only when nothing else was in the order. Elena buys a ready House Espresso and a Guji that is roasted on Tuesday, all of it as one trip, and nobody in the shop heard of the House Espresso before Tuesday. By then somebody else had bought it. The same with a ready bag that goes in a box.

**What.** Every ready bag that was sold asks to be set aside, whatever else is in the order and however it leaves.

- **A pickup with nothing else in it** is as before: it goes to its letter on the shelf, and its customer hears that it is ready.
- **The rest is still roasted, or it goes in a box:** “Keep it. The rest is roasted on Tuesday”, “It goes in a box”. One tap says that it stands with its name on it. The customer hears nothing, because nothing has changed for them.
- **The tap is a tick at the packing table** (`packed_bag`), so it needs no new state of an order, it works without a signal, and it can be taken back. In the evening no phone makes a sound for it: nobody can sell the bag before the shop opens. `toKeep` in `one-trip.ts` says which bags it is about.
- **There is none:** the question is about this bag only, and the rest of the order goes on ([0044](0044-a-bag-that-nobody-can-make.md)).
- **After that tap its grind stays, and so does the name of the order** (`isSetAside`): the bag is ground, and it stands under that letter. The page for changes says so, and still offers the grind of the other bag.
- **They can still cancel** until the order-by time, because that is what the page of the coffee has promised. A bag that nobody has touched can be bought again in the same second. One that is set aside does not stand with the ready bags any more, so it waits in “Take it off the shelf”, and somebody puts it back or sells it again with one tap (`nobodysBags`).

**What follows.** The lists of a shop have one more kind of line, `toKeep`, in the app and on the website. On the day of the roast the list for packing says “Goes with the bag from Tue, Apr 13”, as it does for a bag from an earlier roast. `apps/stage/test/ready-bags.test.ts` walks through it.
