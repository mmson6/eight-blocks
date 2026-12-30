# 0038 "I am here"

December 2026. Drawn as App C.1 to C.13 and roasters 2.2, 2.14, 3.20 to 3.25.

**What.** A customer stands at the counter and presses "I am here". In the shop it rings. The first tap there ends the ring everywhere: hand over, one minute, or not here yet.

One ring is a row in `arrival`, for one person at one shop, with all of their orders that wait on the shelf (`arrival_order`). So two orders ring once and are handed over with one tap. The table says when it rang, who saw it and how it ended. After a day it is gone (`KEEP_DAYS.arrivals`). What stays is a count for each shop and day: how often it rang, and how fast somebody answered (`arrival_day`). Without it we would never know whether the idea works.

**Who rings** is decided in one place without a database (`packages/core/src/team/who-rings.ts`): the tablet at the counter, or the one for everything. If nobody taps for a minute, the phones that were used in this shop today. Without a tablet those phones at once, and a second time everybody who has not said "Off today". A page in a browser rings, too, and never keeps a phone quiet, because nobody knows where that computer stands.

**It never says too much.** The phone of the customer says "They know that you are here" only when a screen in the shop has really shown it. If no screen can ring, if nobody taps for three minutes, or if there is no signal, it says "Say your name", which has always worked.

**The page asks, and nobody waits for a notice.** While the shop is open a tablet asks every ten seconds whether something is new (`getPulse`). The answer is small. So the ring does not depend on Apple or Google, and a hundred shops are no load.

**At a closed door** the same button is "The shop is closed". It rings for whoever leads the shop, with "We open in 5 minutes" and "Closed today", and everybody else with a bag there reads the answer.

**On the lock screen.** An order that is ready stands on the lock screen of an iPhone (a live activity) and as a notice that stays on Android. Our server begins it, changes it and ends it (`use-cases/orders/lock-screen.ts`), so nobody has to open the app. It comes on the first day on which the shop is open for half an hour more, and again on the last day. Apple takes it away after eight hours, so it leaves in the evening and comes back when it is needed. Its button works without a sign-in: each card carries a key that is good for this order on this day. Whoever does not want their name where others can read it switches it off (App 8.17), and then a card that stands there goes at once.

**We also looked at**

- *Finding out by the place of the phone.* It would need the place of the customer all the time, and it is wrong in a street with three shops. The app asks for the place once, and only to say "You are not there yet".
- *Bluetooth in the shop.* A device more that somebody has to charge.
- *A text message to the shop.* It costs money each time, and nobody sees it while they weigh coffee.
- *An open line between the tablet and us (WebSocket).* Quicker by a few seconds. It breaks in every shop with a weak Wi-Fi, and then the tablet has to ask all the same.

**What follows.** A tap that arrives late is dropped for "I am here", "one minute" and "we open in five minutes": later they would only be wrong.
