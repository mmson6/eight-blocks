# 0042 A pickup is a card in the wallet of the phone

December 2026.

**Why.** Many people who order will never install our app, and at the counter they look for an email. Both phones have a place for such things already: Apple Wallet and Google Wallet. A card there opens without a signal, comes up by itself near the shop (iPhone), and nobody has to search for it.

**What.** Whoever has bought something to pick up can take it into the wallet, from the website and from the app. The card says the name, the shop, the day and the hours, and holds the code. It changes by itself, and is over once the bag is handed over, cancelled or stopped. If the hand-over was a wrong tap, it comes back.

- **We make the cards ourselves** (`packages/adapters/src/services/apple-wallet.ts`, `google-wallet.ts`). For Apple that is a small pack of files with our signature beside it, about 200 lines, and `openssl` checks it in the test. Google keeps the card on its own servers and wants only to hear what stands on it.
- **What stands on it is worked out anew each time** from the order (`orders/in-wallet.ts` in core). Our database holds only which card belongs to which order, a print of its last words, and which iPhones have it.
- **No word on it is true only today.** A phone can be without a signal for days, and Apple lets a card change only now and then. So the card says “Thu, Apr 22, 8:00 am to 3:00 pm” and never “until 3:00 pm today”. When the hours of that day are over, the next day stands there.
- **It makes no sound.** That a bag is ready says our notice or our email.
- **An iPhone asks us for the newer card** at addresses that Apple has laid down (`apps/api/src/routes/wallet.ts`). It proves with a word that stands on the card itself that it has it. We keep no such word: it is the number of the card with our signature.
- Without the settings for one of the two there is no button for it.

**We also looked at**

- *A service that makes such cards.* It would know who buys what and where, for $30 and more a month.
- *The usual package for it.* It brings a whole library for signatures along, and we need one kind of them.
- *One card for each shop, for all orders there.* The code at the counter belongs to one order.

**What follows.** Apple's certificate for the cards ends after a year. Then no card changes any more, and nobody can take a new one. Our own watch says so 30 days before (`wallet_ends`). How to make the next one: [`MOBILE.md`](../MOBILE.md), part 6. Google wants to see a card before it lets everybody have one, and for that it wants to know the company.
