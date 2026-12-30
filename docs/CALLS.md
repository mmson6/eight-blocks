# Every call of the API

Made by `pnpm openapi` from `packages/contracts`. Do not edit it by hand. What goes in and what comes out stands in `apps/api/openapi.json`, and which page needs a call in `API.md`.

**Once**: it creates something that must exist once, so it needs an `Idempotency-Key`. The last column is the limit of this call, beside those that hold for everything (`JOBS_AND_MESSAGES.md`, part 6).

## Customers and visitors

| Call | Name | Who | What | From one address |
| --- | --- | --- | --- | --- |
| `POST /v1/shop/webhooks/stripe` | `stripeNews` | Another computer | News from the payment company. The same one twice, or in another order, changes nothing. |  |
| `POST /v1/shop/webhooks/mail` | `letterNews` | Another computer | News of the mail company: a letter came to an address of ours, or an email of ours did not arrive. Twice is once. |  |
| `POST /v1/shop/webhooks/easypost` | `boxNews` | Another computer | News about boxes from the label company. The same one twice changes nothing. |  |
| `GET /v1/shop/status` | `shopStatus` | Everybody | What every page needs: which cities there are, and whether something is switched off. |  |
| `GET /v1/shop/addresses` | `publicAddresses` | Everybody | Every page that a search engine may show: coffees while they are on sale, roasteries, neighborhoods with one. |  |
| `GET /v1/shop/home` | `home` | Everybody | The first page: the next roasts, what is ready, what is roasted this week, who is near. |  |
| `GET /v1/shop/taste-matches` | `tasteMatches` | Everybody | Three coffees of a taste, each from another roaster. Without a taste, three that can be had soonest. |  |
| `GET /v1/shop/how` | `howItWorks` | Everybody | What holds in this city, and one bag that can be ordered now, with its dates. |  |
| `GET /v1/shop/coffees` | `listCoffees` | Everybody | Coffees that can be bought now. Ready ones first, then the next roast, then the closest. |  |
| `GET /v1/shop/roasters/:shop/coffees/:coffee` | `getCoffee` | Everybody | One coffee: what it costs, when it can be had, how it tastes. |  |
| `GET /v1/shop/roasters` | `listRoasters` | Everybody | All roasteries, also those that have not joined. The closest first, or who roasts next. |  |
| `GET /v1/shop/roasters/:shop` | `getRoaster` | Everybody | The page of one roastery: its menu and roast plan, or what is publicly known about it. |  |
| `GET /v1/shop/areas/:area` | `getArea` | Everybody | One neighborhood: who roasts there, what can be picked up there. |  |
| `GET /v1/shop/cities` | `listCities` | Everybody | Every city that is open, and those that open soon. `q`: a town or a ZIP code, and which of them is the closest. |  |
| `GET /v1/shop/areas` | `listAreas` | Everybody | Neighborhoods and ZIP codes by name. Without a question all of them, so a device finds its own. |  |
| `GET /v1/shop/search` | `search` | Everybody | Coffees and roasteries by their words. If nothing fits, what is close in taste. |  |
| `GET /v1/shop/links/:name` | `findShopLink` | Everybody | Which roastery a short address belongs to. |  |
| `POST /v1/shop/links/:name` | `openShopLink` | Everybody | Somebody came through the shop's own code or link. This browser remembers it: their orders are free of fees. |  |
| `POST /v1/shop/waitlist` | `joinWaitlist` | Everybody | One email on the day it happens: a coffee is back, a shop is back, a roastery opens here. | 20 a day |
| `POST /v1/shop/roasters/:shop/follow` | `followByEmail` | Everybody | Hear before each roast, with only an email and no account. | 20 a day |
| `POST /v1/shop/concerns` | `reportConcern` | Everybody | A concern about a roastery: food safety, a false date, somebody pretends to be them. | 5 a day |
| `POST /v1/shop/listings/:listing/reports` | `reportListing` | Everybody | Something on the page of a roastery is wrong, or the owner wants it gone. | 5 a day |
| `POST /v1/shop/listings/:listing/events` | `listingSeen` | Everybody | Counts a view or a click on the page of a roastery that has not joined. |  |
| `POST /v1/shop/stop/:token` | `stopEmails` | Everybody | Stops these emails. The button of the mail program calls it too. | Always works |
| `DELETE /v1/shop/stop/:token` | `startEmailsAgain` | Everybody | Takes it back. |  |
| `GET /v1/shop/me` | `whoAmI` | Everybody | Who is signed in, for the top of every page. null: nobody. |  |
| `PUT /v1/shop/me/following/:shop` | `follow` | Signed in | Hear from this roastery before it roasts. |  |
| `DELETE /v1/shop/me/following/:shop` | `unfollow` | Signed in | Stop hearing from it. |  |
| `PUT /v1/shop/me/following/:shop/about` | `setHearAbout` | Signed in | What to hear about from a roastery that somebody follows: each roast, a new coffee. |  |
| `GET /v1/shop/me/account` | `getAccount` | Signed in | Name, email, how and where somebody is signed in, and a word about each page of the account. |  |
| `GET /v1/shop/me/points` | `getPoints` | Signed in | How many points somebody has, what happened to them, and the rules of today. |  |
| `GET /v1/shop/me/taste` | `getTaste` | Signed in | What somebody likes: their three answers, and what their last bags say. |  |
| `PUT /v1/shop/me/taste` | `saveTaste` | Signed in | The three answers. With none of them we forget what we had. |  |
| `PUT /v1/shop/me/taste/from-orders` | `setTasteFromOrders` | Signed in | Whether the last bags count for what somebody likes. |  |
| `PUT /v1/shop/me/name` | `saveName` | Signed in | The name to say at the counter. |  |
| `POST /v1/shop/me/sessions/end-others` | `signOutElsewhere` | Signed in | Everywhere else is signed out, this browser stays. |  |
| `POST /v1/shop/sign-everyone-out/:token` | `signEveryoneOut` | Everybody | “No, sign everyone out”, from the email about a new sign-in (5.25). |  |
| `GET /v1/shop/email-changes/:token` | `lookAtEmailChange` | Everybody | What the button in 5.44 would change back. |  |
| `POST /v1/shop/email-changes/:token` | `takeEmailBack` | Everybody | The old address counts again, and everybody is signed out. |  |
| `GET /v1/shop/me/addresses` | `listAddresses` | Signed in | The addresses somebody keeps, the one they use first. |  |
| `POST /v1/shop/me/addresses` | `saveAddress` | Signed in | A new address or a changed one. The mail is asked first, and can be overruled. |  |
| `DELETE /v1/shop/me/addresses/:id` | `deleteAddress` | Signed in | This address goes. |  |
| `GET /v1/shop/me/cards` | `listCards` | Signed in | The cards somebody keeps at Stripe. We know the last four numbers. |  |
| `DELETE /v1/shop/me/cards/:id` | `removeCard` | Signed in | This card goes, at Stripe too. |  |
| `POST /v1/shop/me/card-fields` | `openCardFields` | Signed in | Lets the card fields of the checkout show the cards somebody keeps. null: they work without it. |  |
| `GET /v1/shop/me/emails` | `getEmailTopics` | Signed in | Which emails somebody wants, besides those about their orders. |  |
| `PUT /v1/shop/me/emails/:topic` | `setEmailTopic` | Signed in | One kind of email on or off. |  |
| `GET /v1/shop/me/following` | `listFollowing` | Signed in | The roasters somebody follows, by their next roast. |  |
| `POST /v1/shop/me/copy` | `askForCopy` | Signed in | An email with a link to all we know about this person. Once a day. |  |
| `GET /v1/shop/me/copy/:token` | `openCopy` | Signed in | The copy behind that link, made now, for the person it is about. |  |
| `GET /v1/shop/me/leaving` | `lookAtLeaving` | Signed in | What would still wait if somebody deleted their account now. |  |
| `POST /v1/shop/me/leaving` | `deleteAccount` | Signed in | The account goes today. Only what an open order needs stays until 14 days after the last one. |  |
| `GET /v1/shop/me/shelf` | `getShelf` | Signed in | The coffee somebody has at home: what they bought is there by itself. How fresh it is, how much is left, and until when to order more. |  |
| `POST /v1/shop/me/shelf` | `addToShelf` | Signed in | A bag from somewhere else. The app has read its label, or somebody typed it in. The picture never leaves the phone. **Once.** |  |
| `PATCH /v1/shop/me/shelf/:id` | `changeOnShelf` | Signed in | How many cups are left, that a bag is finished, frozen, given away or taken off, and a note. |  |
| `POST /v1/shop/me/brews` | `saveBrew` | Signed in | The timer is done. The cups come off this bag, and how it was says how to grind next time. **Once.** |  |
| `PUT /v1/shop/me/device` | `keepPhone` | Signed in | This phone shows our notices. The app says so each time it opens. It ends with the sign-in, or after 60 days without the app. |  |
| `DELETE /v1/shop/me/device` | `dropPhone` | Signed in | This phone does not let us show anything any more. Until it does, everything comes by email. |  |
| `GET /v1/shop/me/notices/topics` | `getPhoneTopics` | Signed in | Which notices somebody wants on their phone. |  |
| `PUT /v1/shop/me/notices/topics/:topic` | `setPhoneTopic` | Signed in | One kind of notice on or off, on all phones of somebody. |  |
| `GET /v1/shop/me/notices` | `listNotices` | Signed in | What we told somebody in the last 90 days, the newest first. Also what was never shown on a phone. |  |
| `PUT /v1/shop/bag` | `lookAtBag` | Everybody | The whole bag in, the checked bag out: prices, dates, and what has changed since. |  |
| `GET /v1/shop/payment-settings` | `paymentSettings` | Everybody | What the browser needs to show the card fields. |  |
| `POST /v1/shop/checkouts` | `startCheckout` | Everybody | Makes draft orders with tax, discount and the exact postage. Nothing is charged. **Once.** |  |
| `POST /v1/shop/checkouts/:id/email` | `receiptAgain` | The customer, or a guest who paid | The receipt goes out again. For half an hour a guest may correct a mistyped address. |  |
| `POST /v1/shop/receipts/:token` | `openReceipt` | Everybody | The link in a receipt opens this one payment in this browser, without an account. |  |
| `POST /v1/shop/receipts/:token/not-me` | `notMyOrder` | Everybody | Somebody else typed this address. We take it off the order. |  |
| `POST /v1/shop/checkouts/:id/confirm` | `pay` | The customer, or a guest who paid | Checks everything once more and charges the card. If something is different, nothing is charged. **Once.** |  |
| `GET /v1/shop/checkouts/:id` | `getCheckout` | The customer, or a guest who paid | What became of this payment. A page asks again until it is paid. |  |
| `GET /v1/shop/me/notes` | `listNotes` | Signed in | Every coffee somebody has had, with what they think of it. Nobody else ever sees a note. |  |
| `GET /v1/shop/me/invite` | `getMyInvite` | Signed in | Their own link for friends, and what came of it. Never who came. |  |
| `GET /v1/shop/invites/:word` | `getInvite` | Everybody | The link of a friend: whose it is, and what both get. | 60 an hour |
| `POST /v1/shop/invites/:word/open` | `openInvite` | Everybody | This browser remembers for 30 days whose link was opened. The first payment then counts for both. | 60 an hour |
| `GET /v1/shop/gift-days` | `giftDays` | Everybody | The next roasts that a gift can be in. None: the shop does not ship, or no roast takes orders. |  |
| `GET /v1/shop/gifts/:token` | `lookAtGift` | Everybody | The page of whoever gets a gift: who sends it, the coffee, and where it goes. No price. | 120 an hour |
| `PUT /v1/shop/gifts/:token` | `answerGift` | Everybody | Where a gift goes and how it is ground. The address is for this box only, and the giver never sees the street. | 30 an hour |
| `POST /v1/shop/orders/:number/gift` | `askFriendAgain` | The customer, or a guest who paid | The letter to the friend once more, maybe to another address. Three times a day. |  |
| `GET /v1/shop/regular` | `lookAtRegular` | Everybody | What a coffee would cost each time, on which days it is roasted, and how often the shop can keep it up. |  |
| `GET /v1/shop/me/regular` | `listRegularOrders` | Signed in | The regular orders of somebody that go on or wait, each with its next roast. |  |
| `GET /v1/shop/me/regular/:id` | `getRegularOrder` | Signed in | One regular order: its next days, what each costs, the card, and what can be done with it. |  |
| `GET /v1/shop/me/regular/:id/choices` | `getRegularChoices` | Signed in | What a regular order can be changed to: the coffees of the same roaster, their sizes, grinds and rhythms. The closest in taste come first. |  |
| `POST /v1/shop/me/regular/:id/look` | `lookAtRegularChange` | Signed in | What it would cost each time, before anything is saved. |  |
| `PUT /v1/shop/me/regular/:id` | `changeRegular` | Signed in | Another coffee, grind, quantity, rhythm or way. The amount on the button has to be the right one. |  |
| `PUT /v1/shop/me/regular/:id/card` | `payRegularWith` | Signed in | Another card that they keep. If its time has come, the bank is asked at once. |  |
| `PUT /v1/shop/me/regular/:id/skipped/:day` | `skipTurn` | Signed in | Not this time. What the bank kept ready is let go. |  |
| `DELETE /v1/shop/me/regular/:id/skipped/:day` | `keepTurn` | Signed in | This one after all, as long as orders for its roast are open. |  |
| `PUT /v1/shop/me/regular/:id/pause` | `pauseRegular` | Signed in | Nothing is charged while it waits: one month, two, or until they turn it on. |  |
| `DELETE /v1/shop/me/regular/:id/pause` | `resumeRegular` | Signed in | It goes on with the next roast that fits. |  |
| `DELETE /v1/shop/me/regular/:id` | `stopRegular` | Signed in | It is over. An order whose roast has closed still comes. |  |
| `POST /v1/shop/me/cards` | `keepCard` | Signed in | Keeps a card without charging it. **Once.** |  |
| `GET /v1/shop/orders` | `listOrders` | Signed in | My orders: what is on its way first, then the earlier ones, the newest first. |  |
| `GET /v1/shop/orders/:number` | `getOrder` | The customer, or a guest who paid | One order with everything its page needs, and with what is possible right now. |  |
| `PATCH /v1/shop/orders/:number` | `changeOrder` | The customer, or a guest who paid | Grind, name, address, or pickup instead of a box. Until the order-by time. |  |
| `POST /v1/shop/orders/:number/cancel` | `cancelOrder` | The customer, or a guest who paid | Until the order-by time. All the money goes back in the same minute. **Once.** |  |
| `POST /v1/shop/orders/:number/choice` | `answerChoice` | The customer, or a guest who paid | Something changed after paying, and the customer decides how it goes on. **Once.** |  |
| `POST /v1/shop/orders/:number/address-was-right` | `addressWasRight` | The customer, or a guest who paid | A box came back, and the customer says the address was right. If the mail knows the address, it was their mistake. |  |
| `POST /v1/shop/orders/:number/ship` | `payPostage` | The customer, or a guest who paid | A pickup is mailed after all, or a box goes out again. A small payment of its own. **Once.** |  |
| `POST /v1/shop/orders/:number/pass` | `sendToFriend` | The customer, or a guest who paid | Somebody else picks it up. They get the code and the way there by email. |  |
| `POST /v1/shop/orders/:number/again` | `buyItAgain` | The customer, or a guest who paid | Would you buy it again? The shop sees totals only, from five answers on. |  |
| `POST /v1/shop/orders/find` | `findOrder` | Everybody | A guest looks for their orders by email. The answer is the same whether there is one or not. | 5 an hour |
| `GET /v1/shop/orders/:number/problem` | `lookAtProblem` | The customer, or a guest who paid | What a page has to say before a report is sent. Nothing is written. |  |
| `POST /v1/shop/orders/:number/photos` | `sendPhoto` | The customer, or a guest who paid | A picture for a report. The file itself is the body. Where it was taken is thrown away. |  |
| `POST /v1/shop/orders/:number/reports` | `reportProblem` | The customer, or a guest who paid | Something is wrong. Most of it is solved in the same minute. The answer says which page comes next. **Once.** |  |
| `GET /v1/shop/orders/:number/reports/:id` | `getReport` | The customer, or a guest who paid | What became of a report. |  |
| `POST /v1/shop/orders/:number/reports/:id/second-look` | `lookAgain` | The customer, or a guest who paid | We said no, and they ask once more. A person reads all of it again, and that answer is final. |  |
| `POST /v1/shop/orders/:number/reports/:id/turned-up` | `turnedUp` | The customer, or a guest who paid | The box or the bag is there after all. |  |
| `GET /v1/shop/orders/:number/payments` | `getPayments` | The customer, or a guest who paid | Every try to charge the card, every refund, and whether the $3.00 came off. Looked up while they wait. |  |
| `GET /v1/shop/batch-stops/:id` | `getStop` | Everybody | A roast that was stopped. If nobody should drink it, everybody may read it. |  |
| `GET /v1/shop/orders/:number/stops/:id` | `getMyStop` | The customer, or a guest who paid | The same for somebody who has a bag of it, with what they can choose. Opening it counts as read. |  |
| `POST /v1/shop/orders/:number/stops/:id/choice` | `chooseAfterStop` | The customer, or a guest who paid | A new bag, or the money. **Once.** |  |
| `GET /v1/shop/orders/:number/talk` | `getTalk` | The customer, or a guest who paid | The conversation about this order. |  |
| `GET /v1/shop/me/talks` | `listTalks` | Signed in | My conversations with us, the newest first. |  |
| `POST /v1/shop/orders/:number/talk` | `writeAboutOrder` | The customer, or a guest who paid | One more line in the conversation about this order. |  |
| `POST /v1/shop/talk` | `writeToUs` | Everybody | A question to us. One of us answers within four working hours. | 20 a day |
| `POST /v1/shop/orders/:number/talk/right` | `wasItAllRight` | The customer, or a guest who paid | Was everything all right in the end? If not, one of us reads it. With `report`: a week after it was solved. |  |
| `GET /v1/shop/orders/:number/here` | `lookAtHere` | The customer, or a guest who paid | What the shop knows of somebody at its counter. The page asks every few seconds while it is open. |  |
| `POST /v1/shop/orders/:number/here` | `sayHere` | The customer, or a guest who paid | I am here: it rings in the shop, once for all bags of this person. Nobody finds it: it rings again. I am not there yet: nobody has to look any more. |  |
| `POST /v1/shop/orders/:number/have-it` | `sayGotIt` | The customer, or a guest who paid | I have my coffee. It counts like “Hand over” in the shop, and can be taken back for ten minutes. |  |
| `DELETE /v1/shop/orders/:number/have-it` | `undoGotIt` | The customer, or a guest who paid | It was a slip of the finger: the bag is still there. |  |
| `PUT /v1/shop/orders/:number/counter-name` | `nameForCounter` | The customer, or a guest who paid | The same name in letters that the counter can read. It is on the sticker, and it stays for the next orders (App C.13). |  |
| `POST /v1/shop/orders/:number/friend` | `makeFriendLink` | The customer, or a guest who paid | A link for somebody else who picks it up. An older one ends. With an address we send it, too. | 30 a day |
| `DELETE /v1/shop/orders/:number/friend` | `endFriendLink` | The customer, or a guest who paid | I pick it up myself after all. The link shows nothing any more. |  |
| `GET /v1/shop/pickup/:token` | `getFriendPickup` | Everybody | What a friend needs who picks up a bag: the name, the code and the way. Nothing about the money. |  |
| `POST /v1/shop/pickup/:token/here` | `friendSays` | Everybody | The friend is at the counter or not there yet, nobody finds the bag, or the door is closed. A closed door tells the customer, too. |  |
| `PUT /v1/shop/checkouts/:id/phone` | `keepGuestPhone` | The customer, or a guest who paid | This phone paid without an account. It hears about this payment, and about nothing else. |  |
| `GET /v1/shop/lock-screen` | `getLockScreen` | Everybody | Which orders belong on the lock screen now. The app asks when it opens, and puts right what a lost message has left behind. |  |
| `PUT /v1/shop/orders/:number/lock-screen` | `setLockScreen` | The customer, or a guest who paid | “I am coming today” brings the order onto the lock screen (App C.7), and “Not today” takes it away on all phones. |  |
| `PUT /v1/shop/lock-screen/address` | `keepLiveCard` | Everybody | An iPhone gives each card on its lock screen an address of its own, also while the app is closed. Changes go there. The key says which order it is. | 60 an hour |
| `POST /v1/shop/lock-screen/taps` | `tapLockScreen` | Everybody | A tap on the lock screen or under a notice, while the app may be closed. The key says which order it is. | 60 an hour |
| `GET /v1/shop/orders/:number/apple-pass` | `getApplePass` | The customer, or a guest who paid | The pickup as a card for Apple Wallet. The card changes by itself when the pickup moves, and ends with it. | 60 an hour |
| `POST /v1/shop/orders/:number/google-pass` | `makeGooglePass` | The customer, or a guest who paid | The same for Google Wallet. Google keeps the card, and the address puts it into somebody's wallet. | 60 an hour |
| `POST /v1/shop/me/its-me/:id` | `answerItsMe` | Signed in | Yes, it is me, or no: from their own phone. |  |
| `GET /v1/shop/fees` | `lookAtFees` | Everybody | What a shop pays here, and what it would keep in a month with its own numbers. |  |
| `GET /v1/shop/claims/search` | `findRoastery` | Everybody | Find my roastery, also one that has an owner already. |  |
| `GET /v1/shop/claims/:listing` | `getClaim` | Everybody | A page that somebody may claim, the ways to prove it, and where their own claim stands. |  |
| `POST /v1/shop/claims/suggestions` | `suggestRoastery` | Everybody | A roastery that is not in the list. One of us looks within a day. | 10 a day |
| `POST /v1/shop/mistakes` | `tellMistake` | Everybody | A page of ours stopped where it should not. The website, the browser and the app say where and what the program said, and nothing about whom it hit. | 10 a day |
| `GET /v1/shop/prepared/:link` | `lookAtPrepared` | Everybody | What we typed, for whoever has the button of our email. After the first press it says only whose it is. |  |
| `POST /v1/shop/prepared/:link/no` | `refusePreparedShop` | Everybody | They do not want it: what we typed is deleted at once. |  |

## Businesses that buy 5 lb bags

| Call | Name | Who | What | From one address |
| --- | --- | --- | --- | --- |
| `GET /v1/wholesale/companies` | `listCompanies` | Signed in | The businesses that somebody orders for. |  |
| `GET /v1/wholesale/start` | `lookAtStart` | Everybody | How much coffee so many people need, the lowest price for five pounds, and how many roasters bring it there. |  |
| `POST /v1/wholesale/companies` | `openCompany` | Signed in | Opens a business account (Web 13.9). `with`: the roaster whose own link they came through. **Once.** |  |
| `GET /v1/wholesale/:company` | `getCompany` | Signed in | Business details: the company, its people, and the roasters it has an account with. |  |
| `PUT /v1/wholesale/:company` | `changeCompany` | Signed in | Business details, all at once. An order that can still be changed goes to the new address. |  |
| `POST /v1/wholesale/:company/certificate` | `sendCertificate` | Signed in | The resale certificate as a photo or a PDF, 10 MB at most. Each roaster of the company looks at it. | 20 a day |
| `POST /v1/wholesale/:company/people` | `inviteColleague` | Signed in | Asks a colleague by email to order for this company, too. | 20 a day |
| `DELETE /v1/wholesale/:company/people/:id` | `removeColleague` | Signed in | Takes somebody out, or an invitation back. Somebody always has to be left. |  |
| `GET /v1/wholesale/invitations/:token` | `lookAtCompanyInvite` | Everybody | Who asks somebody to order for a business, behind the link in the email. |  |
| `POST /v1/wholesale/invitations/:token` | `acceptCompanyInvite` | Signed in | Whoever holds the link and is signed in orders for this company from now on. The link works once. `into`: it is the same business as one they order for already, so both become one. |  |
| `GET /v1/wholesale/:company/roasters` | `listSuppliers` | Signed in | Roasters who supply businesses (Web 13.10), those with an account first, then the closest. |  |
| `GET /v1/wholesale/:company/sheet` | `getOrderSheet` | Signed in | The order sheet (Web 13.11): every coffee with its price, what they usually buy, the last order, and what is on its way. |  |
| `POST /v1/wholesale/:company/price` | `priceSheet` | Signed in | What these bags cost with sales tax, and when they leave. Changes nothing. |  |
| `POST /v1/wholesale/:company/orders` | `placeBusinessOrder` | Signed in | Places the order: one for each roaster and roast. `totalCents` is the amount on the button. **Once.** |  |
| `GET /v1/wholesale/:company/orders/:number` | `getBusinessOrder` | Signed in | One order of a business. |  |
| `PUT /v1/wholesale/:company/orders/:number` | `changeBusinessOrder` | Signed in | Other bags in the same roast, until orders for it close. |  |
| `DELETE /v1/wholesale/:company/orders/:number` | `cancelBusinessOrder` | Signed in | Takes an order back until orders for its roast close. For a regular one this is “Skip next”. |  |
| `POST /v1/wholesale/:company/samples` | `askForSample` | Signed in | “Free sample”: one bag of one coffee, once from each roaster that offers it. **Once.** |  |
| `GET /v1/wholesale/:company/event` | `suggestForEvent` | Signed in | How much coffee an event needs, from which roast, until when the roaster has to be asked, and what it costs. |  |
| `POST /v1/wholesale/:company/event` | `askForEvent` | Signed in | Asks a roaster for coffee for an event. Nothing is owed before it says yes. **Once.** |  |
| `GET /v1/wholesale/:company/regular` | `listBusinessRegulars` | Signed in | Regular orders (Web 13.12), and what a new one can have in it. |  |
| `POST /v1/wholesale/:company/regular` | `beginBusinessRegular` | Signed in | A new regular order at one roaster that has said yes to this company. **Once.** |  |
| `PUT /v1/wholesale/:company/regular/:id` | `changeBusinessRegular` | Signed in | Other bags, another rhythm or another day, from the next turn on that can still be changed. |  |
| `POST /v1/wholesale/:company/regular/:id` | `setBusinessRegular` | Signed in | Pauses it, lets it go on, or stops it. |  |
| `GET /v1/wholesale/:company/invoices` | `listBusinessBills` | Signed in | Everything that was billed (Web 13.14), the last one first. |  |
| `GET /v1/wholesale/:company/invoices/:number` | `getBusinessBill` | Signed in | One bill with everything on it, and how to pay it. |  |
| `POST /v1/wholesale/:company/invoices/:number/pay` | `payBusinessBill` | Signed in | Pays a bill of ours by card, or by a bank transfer that takes some days. **Once.** |  |
| `POST /v1/wholesale/:company/invoices/:number/sent` | `saidBillSent` | Signed in | They have paid the roaster directly. The roaster looks at its bank and says when it is there. |  |

## A roastery

| Call | Name | Who | What | From one address |
| --- | --- | --- | --- | --- |
| `GET /v1/roaster/:shop/wholesale` | `listBusinessAccounts` | Managers, owners | The businesses of a roaster (Web 13.4), and how it supplies them. `offer` null: it has not begun. |  |
| `PUT /v1/roaster/:shop/wholesale` | `saveWholesaleOffer` | Managers, owners | How the shop supplies businesses. The first time it says yes to our rates, and names the ones it saw. |  |
| `POST /v1/roaster/:shop/wholesale/accounts` | `addBusinessAccount` | Managers, owners | “Add an account”: a business that buys there already. It costs the shop nothing, and gets an invitation by email. **Once.** | 60 a day |
| `GET /v1/roaster/:shop/wholesale/accounts/:id` | `getBusinessAccount` | Managers, owners | One account: who it is, how it pays, its certificate, prices, orders and bills. |  |
| `POST /v1/roaster/:shop/wholesale/accounts/:id/answer` | `answerBusinessAccount` | Managers, owners | “Approve” with how they pay, or no with a reason. |  |
| `PUT /v1/roaster/:shop/wholesale/accounts/:id` | `changeBusinessAccount` | Managers, owners | How they pay from the next bill on, the certificate that the shop holds, and a note only for the shop. |  |
| `POST /v1/roaster/:shop/wholesale/accounts/:id/state` | `closeBusinessAccount` | Managers, owners | Closes an account, or opens it again. What is owed stays owed. |  |
| `GET /v1/roaster/:shop/wholesale/prices` | `getWholesalePrices` | Managers, owners | The price list for five pounds, with a price of its own for each account (Web 13.5). |  |
| `PUT /v1/roaster/:shop/wholesale/prices` | `saveWholesalePrices` | Managers, owners | List prices, and prices of one account. Null for an account is the list price again. |  |
| `POST /v1/roaster/:shop/wholesale/coffees` | `addWholesaleCoffee` | Managers, owners | Puts a coffee of the shop on the list, or a blend that only one account gets. |  |
| `DELETE /v1/roaster/:shop/wholesale/coffees/:id` | `removeWholesaleCoffee` | Managers, owners | Takes a coffee off the list. Orders that are placed keep it. |  |
| `GET /v1/roaster/:shop/wholesale/week` | `getWholesaleWeek` | Staff, managers, owners | Everything for businesses in the roasts of one week (Web 13.6), and what waits for an answer. |  |
| `GET /v1/roaster/:shop/wholesale/orders/:number` | `getWholesaleOrder` | Staff, managers, owners | One order of a business, for the shop. |  |
| `POST /v1/roaster/:shop/wholesale/accounts/:id/orders` | `typeWholesaleOrder` | Staff, managers, owners | An order that came by phone or as a text. **Once.** |  |
| `POST /v1/roaster/:shop/wholesale/orders/:number/answer` | `answerWholesaleOrder` | Managers, owners | Yes or no to an event or a sample. A yes can change the bags. |  |
| `POST /v1/roaster/:shop/wholesale/out` | `wholesaleWentOut` | Staff, managers, owners | “It went out”: these orders stand on a bill now, and each company hears it ten minutes later. |  |
| `POST /v1/roaster/:shop/wholesale/orders/:number/not-out` | `wholesaleNotOut` | Staff, managers, owners | “Take it back”, within ten minutes. |  |
| `POST /v1/roaster/:shop/wholesale/orders/:number/call-off` | `callOffWholesaleOrder` | Managers, owners | The shop cannot make it. The company reads why. |  |
| `POST /v1/roaster/:shop/wholesale/orders/:number/take-off` | `takeOffWholesale` | Managers, owners | Something was wrong with a delivery: so much of the coffee comes off its bill, or off the next one. **Once.** |  |
| `GET /v1/roaster/:shop/wholesale/invoices` | `listWholesaleBills` | Owners, managers, accountant | The bills of a shop, and its part of ours (Web 13.7). |  |
| `GET /v1/roaster/:shop/wholesale/invoices/:number` | `getWholesaleBill` | Owners, managers, accountant | One bill as the shop sees it: only its own coffee, and what it gets of it. |  |
| `POST /v1/roaster/:shop/wholesale/invoices/:number` | `setWholesaleBill` | Managers, owners | “It arrived”, “It did not arrive”, or “Send a reminder”, for a bill that is paid to the shop. |  |
| `PUT /v1/roaster/:shop/packed` | `tickPacked` | Staff, managers, owners | These bags are packed, or not after all. Every device of the shop shows the same ticks. |  |
| `PUT /v1/roaster/:shop/roast-order` | `sortRoast` | Staff, managers, owners | In which order the shop roasts its coffees. It stays for the next roast. |  |
| `PUT /v1/roaster/:shop/roasts/:id/batches` | `putBatchIn` | Staff, managers, owners | The green coffee of a batch is weighed. Without a weight it is only ticked off. |  |
| `DELETE /v1/roaster/:shop/roasts/:id/batches/:product/:batch` | `takeBatchOut` | Staff, managers, owners | The first weight or the tick was a mistake. |  |
| `PUT /v1/roaster/:shop/printer` | `notePrinted` | Staff, managers, owners | What the label printer has printed last, so that the next person puts the right paper in. |  |
| `PATCH /v1/roaster/:shop/habits` | `setShopHabits` | Staff, managers, owners | What a page asks once, and everybody on the shift may answer: when the mail comes, and whether our sticker has to name the shop. |  |
| `PUT /v1/roaster/:shop/shelf-count` | `shelfIsRight` | Staff, managers, owners | Somebody has counted the shelf before closing, and it is right now. |  |
| `GET /v1/roaster/:shop/numbers/batches/:id` | `getBatch` | The whole team | One batch of the roast log, and who has got it. |  |
| `PUT /v1/roaster/:shop/numbers/batches/:id` | `changeBatch` | Staff, managers, owners | Weighed again, or why it lost so much. What stood there before stays readable. |  |
| `PUT /v1/roaster/:shop/coffees/:id/without` | `soldOutOnce` | Staff, managers, owners | Nobody can order it for its next roast any more. For the one after that it is there again by itself. |  |
| `DELETE /v1/roaster/:shop/coffees/:id/without` | `backForRoast` | Staff, managers, owners | There is some for that roast after all. |  |
| `GET /v1/roaster/:shop/green/here` | `getGreenHere` | Staff, managers, owners | Which green coffee is on its way, for whoever unloads it. No price. |  |
| `POST /v1/roaster/:shop/green/here` | `greenIsHere` | Staff, managers, owners | It is here. Whoever leads the shop hears that the price is still missing. |  |
| `PUT /v1/roaster/:shop/numbers/green/arrived/:id` | `correctArrived` | Managers, owners | A delivery was typed wrong: its weight, or what it cost. |  |
| `GET /v1/roaster/:shop/code` | `getShopCode` | The whole team | The code that brings a customer of the shop to its page, without a fee for them. Everybody may show it. |  |
| `POST /v1/roaster/:shop/web-link` | `makeWebLink` | The whole team | Opens a page of the website inside the app, signed in. The link works once and for one minute. |  |
| `POST /v1/roaster/:shop/send-to-me` | `sendToMe` | The whole team | On a device of the shop no sign-in of another company opens, and no file with amounts stays. The page goes to the phone and the inbox of whoever has pressed “It is me”. |  |
| `POST /v1/roaster/:shop/taps` | `sendTaps` | Staff, managers, owners | Taps that have waited on a device without a signal, the oldest first. Each counts once, with the time at which it was made. |  |
| `GET /v1/roaster/mine` | `myShops` | Signed in | Which shops this person can open, and as what. |  |
| `GET /v1/roaster/:shop` | `getWork` | The whole team | The frame around every page of a shop: its name, its state, who looks. |  |
| `GET /v1/roaster/:shop/menu` | `getShopMenu` | The whole team | What stands under each line of the menu on a phone. What somebody may not see is null. |  |
| `GET /v1/roaster/:shop/today` | `getToday` | Staff, managers, owners | One call for the morning screen: what is late, what is roasted, picked up and shipped today. |  |
| `GET /v1/roaster/:shop/roasts/:on` | `getRoast` | Staff, managers, owners | The roast plan of a day: how much of each coffee, and what to pack. `next` is the next one. |  |
| `POST /v1/roaster/:shop/roasts/:id/done` | `markRoasted` | Staff, managers, owners | All roasted, or only some coffees. Customers hear it ten minutes later. |  |
| `POST /v1/roaster/:shop/roasts/:id/undo` | `undoRoasted` | Staff, managers, owners | Within ten minutes. Nobody has heard of it yet. |  |
| `POST /v1/roaster/:shop/roasts/:id/move` | `moveRoast` | Managers, owners | The whole roast on another day. Everybody in it hears it, and may take the money instead. |  |
| `POST /v1/roaster/:shop/roasts/:id/cancel` | `cancelRoast` | Managers, owners | Nobody gets coffee from it, or not of these coffees. Each customer picks: the next roast, another coffee, or the money. |  |
| `PUT /v1/roaster/:shop/roasts/:id/extra` | `setExtra` | Staff, managers, owners | Their own bags in the same roast: website, wholesale, shelf. |  |
| `GET /v1/roaster/:shop/stickers` | `getStickers` | Staff, managers, owners | One sticker for each bag of a roast, or of one order. |  |
| `GET /v1/roaster/:shop/cards` | `getGiftCards` | Staff, managers, owners | The cards that go into the boxes of gifts: of one order, or of all that have not left yet. No price. |  |
| `GET /v1/roaster/:shop/orders` | `listShopOrders` | Staff, managers, owners | Orders by what has to happen with them, or by a name or number. |  |
| `POST /v1/roaster/:shop/shown-code` | `lookAtCode` | Staff, managers, owners | Whose bag it is, from the four numbers, or from the picture on a phone. Nothing found: nobody has this code. |  |
| `GET /v1/roaster/:shop/orders/:number` | `getShopOrder` | Staff, managers, owners | One order as the shop sees it. |  |
| `POST /v1/roaster/:shop/ready` | `markReady` | Staff, managers, owners | These bags stand on the shelf. Each customer gets an email, and the seven days start. |  |
| `POST /v1/roaster/:shop/ready/undo` | `undoReady` | Staff, managers, owners | The wrong names, within two minutes. Nobody has heard of it yet. |  |
| `POST /v1/roaster/:shop/orders/:number/hand-over` | `handOver` | Staff, managers, owners | The bag is in their hands. A tap without a signal carries its own time. |  |
| `POST /v1/roaster/:shop/bags/hand-over` | `handOverMany` | Staff, managers, owners | One person, several bags: all of them at once, or none. |  |
| `POST /v1/roaster/:shop/orders/:number/counter` | `atCounter` | Staff, managers, owners | What happened to a bag: another one given, none left, or it lay on the table when they were gone. |  |
| `POST /v1/roaster/:shop/orders/:number/hide-name` | `hideName` | Staff, managers, owners | Somebody has typed an insult. The number of the order stands in its place, and we hear of it. |  |
| `POST /v1/roaster/:shop/new-time` | `sayNewTime` | Staff, managers, owners | Their bags are ready later. They hear it right away, and until then nobody can take the money back. |  |
| `POST /v1/roaster/:shop/ask-later` | `askLater` | Staff, managers, owners | “Did you roast today?” Later tonight. Whoever says it twice is asked at nine from then on. |  |
| `POST /v1/roaster/:shop/roasts/:id/early` | `roastEarly` | Managers, owners | A day early: orders for it close now, and the regular orders of that day come along. |  |
| `GET /v1/roaster/:shop/other-days/:day` | `lookAtOtherDay` | Staff, managers, owners | Who would be hit by other hours on this day, and what is set for it already. |  |
| `PUT /v1/roaster/:shop/other-days/:day` | `setOtherDay` | Staff, managers, owners | Other hours on one day, closed, or only a sentence for whoever comes. Staff can do it for today. |  |
| `DELETE /v1/roaster/:shop/other-days/:day` | `removeOtherDay` | Staff, managers, owners | As usual after all. |  |
| `GET /v1/roaster/:shop/other-days` | `listOtherDays` | Staff, managers, owners | Single days with other hours, from today on. |  |
| `POST /v1/roaster/:shop/orders/:number/undo` | `undoHandOver` | Staff, managers, owners | Wrong person, within ten minutes. |  |
| `POST /v1/roaster/:shop/orders/:number/cannot-make` | `cannotMake` | Staff, managers, owners | We ask the customer what they want instead. |  |
| `POST /v1/roaster/:shop/orders/:number/message` | `writeToCustomer` | Staff, managers, owners | We send it for them and pass on the reply. |  |
| `PUT /v1/roaster/:shop/orders/:number/off-shelf` | `takeOffShelf` | Staff, managers, owners | This bag belongs to nobody any more, and is off the shelf. A fresh one can be sold again. |  |
| `POST /v1/roaster/:shop/orders/:number/box-damaged` | `boxDamaged` | Staff, managers, owners | The box came back, and the bags in it are damaged. We pay for new ones. |  |
| `POST /v1/roaster/:shop/orders/:number/from-shelf` | `fromShelf` | Staff, managers, owners | A good bag of it stands on the shelf, so the new one goes out today. |  |
| `GET /v1/roaster/:shop/labels` | `listBoxes` | Staff, managers, owners | Boxes that go out: with a label, and without one. |  |
| `POST /v1/roaster/:shop/labels` | `printLabels` | Staff, managers, owners | Buys one label for each box. Twice buys once. |  |
| `POST /v1/roaster/:shop/orders/:number/label/cancel` | `cancelLabel` | Staff, managers, owners | Not shipping this one. The label gives its price back. |  |
| `POST /v1/roaster/:shop/labels/collect` | `askToCollect` | Staff, managers, owners | The mail collects the boxes, free, with the next mail. |  |
| `POST /v1/roaster/:shop/pause` | `pauseShop` | Managers, owners | No new orders for a while. What is paid goes on. |  |
| `POST /v1/roaster/:shop/resume` | `resumeShop` | Managers, owners | Orders are on again. |  |
| `POST /v1/roaster/:shop/test-order` | `placeTestOrder` | Managers, owners | One order that never counts, to see both sides once. |  |
| `POST /v1/roaster/:shop/orders/:number/roast-test` | `roastTestOrder` | Staff, managers, owners | The test order does not wait for its roast day. |  |
| `DELETE /v1/roaster/:shop/test-order/:number` | `removeTestOrder` | Managers, owners | Takes the test order away. Tomorrow it goes by itself. |  |
| `GET /v1/roaster/:shop/problems` | `listShopProblems` | Staff, managers, owners | Everything that went wrong in six months, from here and from their own counter. |  |
| `GET /v1/roaster/:shop/problems/:id` | `getShopProblem` | Staff, managers, owners | One report, as the shop sees it: what was said, what we did, and what it costs. |  |
| `POST /v1/roaster/:shop/problems/:id/agree` | `agreeWithProblem` | Staff, managers, owners | That is right. |  |
| `POST /v1/roaster/:shop/problems/:id/disagree` | `disagreeWithProblem` | Managers, owners | A person reads both sides again. The customer keeps the new bag either way. |  |
| `POST /v1/roaster/:shop/problems/:id/answer` | `answerShopQuestion` | Staff, managers, owners | Who picked it up? Is it still there? One tap within 24 hours. |  |
| `POST /v1/roaster/:shop/photos` | `sendShopPhoto` | Staff, managers, owners | A picture of the shop for a report. The file itself is the body. |  |
| `POST /v1/roaster/:shop/problems` | `addOwnProblem` | Staff, managers, owners | Something went wrong at their own counter, on their website or at a café. |  |
| `GET /v1/roaster/:shop/quality` | `getQuality` | Staff, managers, owners | What the pattern says: kinds of problems, problems in 100 orders, and what people taste. |  |
| `GET /v1/roaster/:shop/batches` | `lookAtBatch` | Staff, managers, owners | Where the bags of one roast are, before it is stopped. |  |
| `POST /v1/roaster/:shop/batch-stops` | `stopBatch` | Staff, managers, owners | Takes one roast off sale and tells everybody who bought it here. **Once.** |  |
| `GET /v1/roaster/:shop/batch-stops/:id` | `getShopStop` | Staff, managers, owners | A stopped batch: who has read it, what they chose, what is left to do. |  |
| `POST /v1/roaster/:shop/batch-stops/:id/reopen` | `reopenBatch` | Staff, managers, owners | This coffee is fine again. Only we can open what nobody should drink. |  |
| `PUT /v1/roaster/:shop/batch-stops/:id/steps/:step` | `tickStopStep` | Staff, managers, owners | One thing after a stopped batch is done. |  |
| `POST /v1/roaster/:shop/pulse` | `getPulse` | Staff, managers, owners | Is anything new? A tablet asks every ten seconds while the shop is open, and says how it is. |  |
| `POST /v1/roaster/:shop/here/:id` | `answerHere` | Staff, managers, owners | Somebody has seen the person at the counter or at the door. The first tap ends the ring on every device. |  |
| `POST /v1/roaster-devices` | `askForShop` | Everybody | A new tablet shows a code. An owner or a manager lets it in with it. | 60 an hour |
| `POST /v1/roaster-devices/:id` | `didTheyLetMeIn` | Everybody | The new tablet asks every few seconds. After a yes it signs in with the same word. | Always works |
| `GET /v1/roaster/:shop/devices/asking/:code` | `getAskingDevice` | Managers, owners | What stands behind a code: “Add this iPad to Blue Door?” |  |
| `POST /v1/roaster/:shop/devices` | `addShopDevice` | Managers, owners | Yes, add it. It works as staff, and stays when somebody leaves. |  |
| `GET /v1/roaster/:shop/devices` | `listShopDevices` | Managers, owners | The tablets and phones that belong to the shop, and how each of them is. |  |
| `PATCH /v1/roaster/:shop/devices/:id` | `setShopDevice` | Managers, owners | Where one of them stands, and what it does. |  |
| `PATCH /v1/roaster/:shop/device` | `setThisDevice` | Staff, managers, owners | The same, on the tablet itself, by anybody on the shift. |  |
| `POST /v1/roaster/:shop/devices/:id/ring` | `letItRing` | Managers, owners | Let it ring now, to find out whether one hears it. |  |
| `DELETE /v1/roaster/:shop/devices/:id` | `signOutDevice` | Managers, owners | Signed out, from anywhere. It forgets the names on it. |  |
| `GET /v1/roaster/:shop/device/people` | `whoIsOnShift` | Staff, managers, owners | Who may see more on this tablet: the first names, and nothing else. |  |
| `POST /v1/roaster/:shop/device/its-me` | `askItsMe` | Staff, managers, owners | It is me: this person’s own phone asks “Is it you, at the counter?” |  |
| `GET /v1/roaster/:shop/device/its-me/:id` | `didTheySayYes` | Staff, managers, owners | What this person has said on their phone. The tablet asks while it waits. |  |
| `POST /v1/roaster/:shop/device/its-me/:id/email` | `askItsMeByEmail` | Staff, managers, owners | The phone is not here: six numbers by email instead. |  |
| `POST /v1/roaster/:shop/device/its-me/:id/code` | `typeItsMe` | Staff, managers, owners | The six numbers from the email. |  |
| `DELETE /v1/roaster/:shop/device/its-me` | `endItsMe` | Staff, managers, owners | The ten minutes are over: a tap on “End”, a dark screen, or another app. |  |
| `PUT /v1/roaster-phone` | `keepTeamPhone` | Signed in | This phone shows our notices about the shops of this person. The app says so each time it opens. |  |
| `DELETE /v1/roaster-phone` | `dropTeamPhone` | Signed in | It does not let us show anything any more. |  |
| `GET /v1/roaster/:shop/phone-alerts` | `getPhoneAlerts` | The whole team | What comes to this person’s phone from this shop, and until when they are on vacation. |  |
| `PATCH /v1/roaster/:shop/phone-alerts` | `setPhoneAlerts` | The whole team | One or more of them on or off. |  |
| `PUT /v1/roaster-vacation` | `setVacation` | Signed in | Quiet until the chosen day, for all shops of this person. Only a coffee that nobody should drink comes all the same. |  |
| `PUT /v1/roaster/:shop/off-today` | `setOffToday` | The whole team | This phone says nothing about the counter of this shop until tomorrow. |  |
| `GET /v1/roaster/:shop/notes` | `listShopNotes` | The whole team | What happened, as far as this person may see it: two weeks, the newest first. |  |
| `GET /v1/roaster/:shop/coffees` | `listShopCoffees` | Staff, managers, owners | Everything on the shelf of a shop, also drafts and what is archived, in the shop's own order. |  |
| `GET /v1/roaster/:shop/coffees/:id` | `getShopCoffee` | Staff, managers, owners | One coffee with everything its owner can change. |  |
| `POST /v1/roaster/:shop/coffees` | `addCoffee` | Managers, owners | Name, taste, a price, a roast day: enough to sell it. Or a copy of another one. |  |
| `PATCH /v1/roaster/:shop/coffees/:id` | `changeCoffee` | Managers, owners | Any of its fields. What is not named stays. |  |
| `PUT /v1/roaster/:shop/coffees/:id/state` | `setCoffeeState` | Staff, managers, owners | On sale, sold out, season over, a draft again, archived. Staff may only say sold out and on sale. |  |
| `DELETE /v1/roaster/:shop/coffees/:id` | `deleteCoffee` | Managers, owners | Only a coffee that nobody ever bought. |  |
| `PUT /v1/roaster/:shop/coffee-order` | `sortCoffees` | Managers, owners | The order of the coffees on the page of the shop. |  |
| `POST /v1/roaster/:shop/coffees/:id/sizes` | `saveSize` | Managers, owners | A size and its price. New orders pay it, old ones keep theirs. |  |
| `DELETE /v1/roaster/:shop/coffees/:id/sizes/:size` | `deleteSize` | Managers, owners | Takes a size away. One that was sold is only switched off. |  |
| `GET /v1/roaster/:shop/coffees/:id/keeps` | `whatItKeeps` | Owners, managers, accountant | What a bag of this weight at this price leaves, while the owner types. |  |
| `PUT /v1/roaster/:shop/coffees/:id/recipes/:method` | `saveRecipe` | Managers, owners | How the shop brews it. The app turns the steps into a timer. |  |
| `DELETE /v1/roaster/:shop/coffees/:id/recipes/:method` | `deleteRecipe` | Managers, owners | Takes one way to brew it away. |  |
| `POST /v1/roaster/:shop/pictures/:what` | `sendShopPicture` | Managers, owners | A picture for a coffee, the page, or a mug. The file itself is the body. |  |
| `POST /v1/roaster/:shop/label` | `readLabel` | Managers, owners | Name, origin, notes and size from a photo of the bag. The owner checks it. The picture is the body. |  |
| `PUT /v1/roaster/:shop/coffees/:id/photos` | `setCoffeePhotos` | Managers, owners | All pictures of a coffee in their order. What is not named goes away. |  |
| `PUT /v1/roaster/:shop/ready-bags` | `setReadyBags` | Staff, managers, owners | Bags that are roasted already. They leave the page seven days after the roast. |  |
| `POST /v1/roaster/:shop/coffees/change-many` | `changeMany` | Managers, owners | One change to several coffees. With `look` it only says what would happen. |  |
| `POST /v1/roaster/:shop/sets/look` | `lookAtSet` | Managers, owners | What a set would cost one by one, what it leaves, and whether its coffees share a roast day. |  |
| `POST /v1/roaster/:shop/sets` | `saveSet` | Managers, owners | Two or three coffees for one price, all from one roast. |  |
| `GET /v1/roaster/:shop/goods` | `listGoods` | Managers, owners | Mugs and other things: shown here, paid at their counter. |  |
| `POST /v1/roaster/:shop/goods` | `saveGood` | Managers, owners | Adds or changes one of them. |  |
| `DELETE /v1/roaster/:shop/goods/:id` | `deleteGood` | Managers, owners | Takes one of them away. |  |
| `POST /v1/roaster/:shop/interest` | `wouldLike` | Managers, owners | “I would”: how many shops ask for a thing we do not have yet. |  |
| `POST /v1/roaster/:shop/imports/store` | `importFromStore` | Managers, owners | Reads the public product list of their Shopify store. |  |
| `POST /v1/roaster/:shop/imports/file/:source` | `importFromFile` | Managers, owners | A CSV or Excel file of their shop system. The file itself is the body. |  |
| `GET /v1/roaster/:shop/imports/:id` | `getImport` | Managers, owners | What was found, before anything is brought in. |  |
| `PUT /v1/roaster/:shop/imports/:id/columns` | `setImportColumns` | Managers, owners | What each column means, and what an unclear size weighs. Remembered for the next file. |  |
| `POST /v1/roaster/:shop/imports/:id/finish` | `finishImport` | Managers, owners | Brings the coffees in as drafts, and publishes those that were ticked and need nothing. |  |
| `GET /v1/roaster/:shop/store` | `getStore` | Managers, owners | Their own store, whether we look at it every night, and what changed there. |  |
| `PATCH /v1/roaster/:shop/store` | `setStore` | Managers, owners | Look every night or not, and take small price changes without asking. |  |
| `POST /v1/roaster/:shop/store/changes` | `answerStoreChange` | Managers, owners | Takes what changed over, or not now. |  |
| `GET /v1/roaster/:shop/roast-days` | `getRoastDays` | Managers, owners | When the shop roasts, when orders close, when pickup starts, and its days off. |  |
| `POST /v1/roaster/:shop/roast-days` | `saveRoastDay` | Managers, owners | “Every Tuesday”. A roast that already has orders keeps its times. |  |
| `DELETE /v1/roaster/:shop/roast-days/:id` | `stopRoastDay` | Managers, owners | No more roasts on this weekday. Refused while one of them has orders: they are moved first. |  |
| `POST /v1/roaster/:shop/extra-roasts` | `addExtraRoast` | Managers, owners | One roast on a day of its own. |  |
| `GET /v1/roaster/:shop/roasts/:id/look` | `lookAtMove` | Managers, owners | What happens if this whole roast moves to another day. |  |
| `GET /v1/roaster/:shop/days-off/look` | `lookAtDaysOff` | Managers, owners | Which roasts and bags a break would touch. |  |
| `POST /v1/roaster/:shop/days-off` | `addDaysOff` | Managers, owners | Closed on these days: no roast, no pickup. Refused while a roast in it has orders. |  |
| `DELETE /v1/roaster/:shop/days-off/:id` | `deleteDaysOff` | Managers, owners | Open after all. |  |
| `GET /v1/roaster/:shop/place` | `getPlace` | Managers, owners | Where and when people pick up, and whether boxes go out. |  |
| `PATCH /v1/roaster/:shop/place` | `savePlace` | Managers, owners | Hours count at once. A new address waits for us in the first week. |  |
| `GET /v1/roaster/:shop/page` | `getPageOfShop` | Staff, managers, owners | What stands on the public page, for the team. |  |
| `PATCH /v1/roaster/:shop/page` | `savePageOfShop` | Managers, owners | Words, phone, Instagram and pictures of the page. |  |
| `GET /v1/roaster/:shop/links` | `getLinks` | Managers, owners | The short address, what came through it, and the customers they had before. |  |
| `POST /v1/roaster/:shop/links/name` | `chooseLinkName` | Managers, owners | Once and for good, because it is printed. |  |
| `POST /v1/roaster/:shop/own-customers` | `addOwnCustomers` | Managers, owners | Emails of customers they already have. They count as theirs here, and we never write to them. |  |
| `GET /v1/roaster/:shop/machine` | `getMachine` | Managers, owners | The roaster, and what each coffee loses in it. |  |
| `PUT /v1/roaster/:shop/machine` | `saveMachine` | Managers, owners | Four numbers, once. The roast plan works out the batches. |  |
| `GET /v1/roaster/:shop/customers` | `listCustomers` | Managers, owners | Who bought here, whoever bought most often first. An email only of people the shop brought. |  |
| `GET /v1/roaster/:shop/customers/yours` | `takeCustomers` | Managers, owners | Everybody the shop brought itself, for its own file. |  |
| `GET /v1/roaster/:shop/news` | `getNews` | Managers, owners | How many would read it, from when on the shop may write again, and what it wrote before. |  |
| `POST /v1/roaster/:shop/news` | `sendNews` | Managers, owners | It goes out at eight the next morning, with everything else of that morning. |  |
| `POST /v1/roaster/:shop/news/test` | `testNews` | Managers, owners | The same email, now, only to whoever writes it. | 10 an hour |
| `DELETE /v1/roaster/:shop/news/:id` | `takeNewsBack` | Managers, owners | As long as nobody has read it. |  |
| `GET /v1/roaster/:shop/scorecard` | `getScorecard` | Managers, owners | Four numbers of the last thirty days against their goals. Nobody else sees them. |  |
| `GET /v1/roaster/:shop/team` | `getTeam` | The whole team | The team. Everybody sees their own line and what they hear about; only an owner sees the others. |  |
| `POST /v1/roaster/:shop/team/invites` | `invitePerson` | Owners | Invites somebody by email. The link works for a week. |  |
| `POST /v1/roaster/:shop/team/invites/:id/again` | `invitePersonAgain` | Owners | Sends a new link. The old one stops. |  |
| `DELETE /v1/roaster/:shop/team/invites/:id` | `deleteInvite` | Owners | Takes an invite back. |  |
| `PATCH /v1/roaster/:shop/team/:person` | `changePerson` | Owners | What somebody may do. A shop always keeps at least one owner. |  |
| `DELETE /v1/roaster/:shop/team/:person` | `removePerson` | Owners | They are out at once, on every device. |  |
| `PUT /v1/roaster/:shop/alerts` | `setAlerts` | The whole team | What this person hears about. Everybody sets their own. |  |
| `GET /v1/roaster/:shop/access-requests/:id` | `getAccessRequest` | Owners | Somebody asks for the page of this shop. |  |
| `POST /v1/roaster/:shop/access-requests/:id/answer` | `answerAccessRequest` | Owners | Yes as staff, yes as an owner, or nobody knows this person. |  |
| `POST /v1/roaster/:shop/hand-over` | `handOverRoastery` | Owners | Selling the roastery: the present owner says who gets it, and confirms it by email. |  |
| `POST /v1/roaster/:shop/hand-over/confirm` | `confirmHandOver` | Owners | The yes of the present owner. Now the new one is invited. |  |
| `DELETE /v1/roaster/:shop/hand-over` | `cancelHandOver` | Owners | Everything stays as it was. |  |
| `GET /v1/roaster/invites/:link` | `lookAtInvite` | Everybody | What stands behind the button of an invite. |  |
| `POST /v1/roaster/invites/:link/again` | `askForInvite` | Everybody | The link of an invite has ended, and somebody still wants to come in. The owners hear it, once a day at most. |  |
| `POST /v1/roaster/invites/:link/accept` | `acceptInvite` | Signed in | Comes in. Only somebody signed in with the address the invite went to. |  |
| `GET /v1/roaster/:shop/leaving` | `getLeaving` | Owners | What happens when a shop stops selling here, with the days. |  |
| `POST /v1/roaster/:shop/leaving` | `giveNotice` | Owners | 30 days’ notice, no fee. |  |
| `DELETE /v1/roaster/:shop/leaving` | `takeNoticeBack` | Owners | They stay after all. |  |
| `GET /v1/roaster/:shop/details-check` | `getDetailsCheck` | Managers, owners | Once a year: is this still right? |  |
| `POST /v1/roaster/:shop/details-check` | `answerDetails` | Owners | All of it is right. The answer carries their name. |  |
| `GET /v1/roaster/:shop/payouts` | `getPayouts` | Owners, managers, accountant | Every week that was paid, what is on its way, and what comes next. |  |
| `GET /v1/roaster/:shop/payouts/:id` | `getStatement` | Owners, managers, accountant | One payout, order by order. The total is the deposit at the bank, to the cent. |  |
| `GET /v1/roaster/:shop/payout-years/:year` | `getPayoutYear` | Owners, managers, accountant | Month by month, for the accountant, with the sales tax and the amount on the 1099-K. |  |
| `POST /v1/roaster/:shop/payouts/:id/again` | `sendPayoutAgain` | Owners | The bank had sent it back. It goes out once more. |  |
| `GET /v1/roaster/:shop/setup` | `getSetup` | Managers, owners | The seven steps, what is still missing, and the day it opens. |  |
| `PUT /v1/roaster/:shop/setup/business` | `saveBusiness` | Managers, owners | Who the business is, and its account at the tax office. |  |
| `POST /v1/roaster/:shop/papers` | `sendShopPaper` | Managers, owners | A photo or a PDF of a license. The file itself is the body. |  |
| `POST /v1/roaster/:shop/setup/license` | `sendLicense` | Managers, owners | A license, or the receipt of its renewal. We look within one working day. |  |
| `GET /v1/roaster/:shop/agreement` | `getAgreement` | Managers, owners | The newest version, what is different in it, and the fees this shop is offered. |  |
| `POST /v1/roaster/:shop/agreement` | `signAgreement` | Owners | The owner types their name. It keeps the version and the fees that stood on the page. |  |
| `GET /v1/roaster/:shop/bank` | `getBank` | Owners | Whether money can go to the shop's bank, and what waits. |  |
| `POST /v1/roaster/:shop/bank/form` | `openBankForm` | Owners | A secret for Stripe's own form in the browser. It works once. |  |
| `POST /v1/roaster/:shop/opening` | `askToOpen` | Managers, owners | Everything is there: the shop should open on this day. We look once before. |  |
| `GET /v1/roaster/:shop/numbers/week` | `getWeek` | Owners, managers, accountant | What was kept in a week, where the money went, and three things to do. |  |
| `GET /v1/roaster/:shop/numbers/so-far` | `getWeekSoFar` | Owners, managers, accountant | What was sold since Monday, place by place, and whether that is more than a week ago at the same time. |  |
| `GET /v1/roaster/:shop/numbers/shared-week` | `getSharedWeek` | The whole team | The last review as it was written, for somebody on the team whom the owner lets see it. |  |
| `GET /v1/roaster/:shop/numbers/how` | `getHow` | Owners, managers, accountant | A week line by line, and where each number comes from. |  |
| `GET /v1/roaster/:shop/numbers/month` | `getMonth` | Owners, managers, accountant | A month against the same one a year before. |  |
| `GET /v1/roaster/:shop/numbers/sales` | `getSales` | Owners, managers, accountant | What was sold, by place, coffee, day and hour. |  |
| `GET /v1/roaster/:shop/numbers/coffees/:id` | `getCoffeeNumbers` | Owners, managers, accountant | One coffee: what it leaves in a week, at which place, and what people say. |  |
| `GET /v1/roaster/:shop/numbers/bags` | `getBags` | Owners, managers, accountant | What each bag leaves, and how many pay for the shop. |  |
| `GET /v1/roaster/:shop/numbers/customers` | `getRegulars` | Owners, managers, accountant | Who comes back. An accountant reads no names. |  |
| `GET /v1/roaster/:shop/numbers/own-customers` | `listOwnCustomers` | Managers, owners | Everybody from the shop’s own files, for its own list. Nobody whom we brought is in it. |  |
| `GET /v1/roaster/:shop/numbers/customers/:person` | `getRegular` | Managers, owners | One regular who has gone quiet, before somebody writes to them. |  |
| `POST /v1/roaster/:shop/numbers/customers/:person/message` | `writeToRegular` | Managers, owners | One message to a regular who allowed it. At most one in 90 days. **Once.** |  |
| `GET /v1/roaster/:shop/numbers/eightblocks` | `getHere` | Owners, managers, accountant | What Eight Blocks brought in four weeks, and what it cost. |  |
| `GET /v1/roaster/:shop/numbers/goal` | `getGoal` | Owners, managers, accountant | The number to reach, and three ways to it. |  |
| `PUT /v1/roaster/:shop/numbers/goal` | `setGoal` | Managers, owners | Sets the goal, or ends it. |  |
| `PUT /v1/roaster/:shop/numbers/steps` | `answerStep` | Managers, owners | “I did it”, “Not now”, or taking that back. |  |
| `POST /v1/roaster/:shop/numbers/notes` | `saveWeekNote` | Managers, owners | A note that explains a bump next year. With an id it is changed. |  |
| `DELETE /v1/roaster/:shop/numbers/notes/:id` | `deleteWeekNote` | Managers, owners | Takes a note away. |  |
| `PUT /v1/roaster/:shop/numbers/month-notes/:month` | `saveMonthNote` | Managers, owners | What went well in a month, and what to change. Both come back in the next one. |  |
| `GET /v1/roaster/:shop/numbers/readers` | `listReaders` | Managers, owners | Who else may read the numbers, to send them a link. |  |
| `POST /v1/roaster/:shop/numbers/share` | `shareNumbers` | Managers, owners | An email with a link to a week, a month or a year. It holds no amount. **Once.** |  |
| `GET /v1/roaster/:shop/numbers/ahead` | `getAhead` | Owners, managers, accountant | Ten weeks on one page: bags, green, the bank, and fixed days. |  |
| `POST /v1/roaster/:shop/numbers/calendar` | `makeCalendar` | Owners, managers, accountant | An address for a calendar program. A new one ends the one before. |  |
| `GET /v1/roaster/:shop/numbers/ahead/roasting` | `getRoasting` | Owners, managers, accountant | How many bags to expect, and what to roast next. |  |
| `POST /v1/roaster/:shop/numbers/events/effect` | `tryEvent` | Managers, owners | What an event changes, before it is saved. |  |
| `POST /v1/roaster/:shop/numbers/events` | `saveEvent` | Managers, owners | Something only the shop knows: a market, a holiday, a new café. With an id it is changed. |  |
| `DELETE /v1/roaster/:shop/numbers/events/:id` | `deleteEvent` | Managers, owners | Takes an event out of the plan. |  |
| `GET /v1/roaster/:shop/numbers/ahead/cash` | `getCash` | Owners, managers, accountant | The bank, day by day, and the one change that helps most. |  |
| `PUT /v1/roaster/:shop/numbers/balance` | `setBalance` | Managers, owners | What is in the bank this morning. |  |
| `GET /v1/roaster/:shop/numbers/ahead/what-if` | `getWhatIf` | Owners, managers, accountant | A usual week. The page moves its parts by itself. |  |
| `GET /v1/roaster/:shop/numbers/ahead/seasons` | `getSeasons` | Owners, managers, accountant | Last year, month by month, and the dates to get ready for this one. |  |
| `GET /v1/roaster/:shop/numbers/green` | `getGreen` | Owners, managers, accountant | How long each green coffee lasts, and what to order next. |  |
| `GET /v1/roaster/:shop/numbers/green/order` | `getGreenOrder` | Owners, managers, accountant | One order to one importer, with the text for the email. |  |
| `POST /v1/roaster/:shop/numbers/green/orders` | `greenOrdered` | Managers, owners | “I ordered it.” From now on it is on its way. **Once.** |  |
| `DELETE /v1/roaster/:shop/numbers/green/orders/:id` | `greenNotComing` | Managers, owners | An order that never came, or was called off. |  |
| `GET /v1/roaster/:shop/numbers/green/arrived` | `getArrived` | Managers, owners | What the form “Green arrived” knows already. |  |
| `POST /v1/roaster/:shop/numbers/green/arrived` | `greenArrived` | Managers, owners | Green stands in the shop. The delivery is a part of the price of each pound. **Once.** |  |
| `GET /v1/roaster/:shop/numbers/green/count` | `getGreenCount` | The whole team | The shelf by the books, to count it. Staff see the names only. |  |
| `POST /v1/roaster/:shop/numbers/green/count` | `countGreen` | Staff, managers, owners | What is really on the shelf. After this every plan is right again. |  |
| `GET /v1/roaster/:shop/numbers/green/lots/:id` | `getLot` | Owners, managers, accountant | One green coffee: what is there, what it cost, where it went. |  |
| `PUT /v1/roaster/:shop/numbers/green/lots/:id` | `saveLot` | Managers, owners | The size of its bags, the days to spare, who sells it, and “there is no more of it”. |  |
| `GET /v1/roaster/:shop/numbers/batches` | `getRoastLog` | The whole team | Every batch: green in, roasted out, and the one that lost too much. |  |
| `GET /v1/roaster/:shop/numbers/batches/next` | `getScale` | Staff, managers, owners | What can be put on the scale today, with the number of its next batch. |  |
| `POST /v1/roaster/:shop/numbers/batches` | `weighBatch` | Staff, managers, owners | Green in, roasted out. Says at once if it lost too much. |  |
| `PATCH /v1/roaster/:shop/numbers/batches/:id` | `noteBatch` | Staff, managers, owners | Why this batch was different. |  |
| `GET /v1/roaster/:shop/numbers/costs` | `getCosts` | Owners, managers, accountant | What was paid in a month, against a usual one. |  |
| `GET /v1/roaster/:shop/numbers/costs/:id` | `getCost` | Owners, managers, accountant | One payment. |  |
| `POST /v1/roaster/:shop/numbers/costs` | `saveCost` | Managers, owners | A payment, once or again and again. With an id it is changed. **Once.** |  |
| `DELETE /v1/roaster/:shop/numbers/costs/:id` | `deleteCost` | Managers, owners | Takes a payment off the list. |  |
| `GET /v1/roaster/:shop/numbers/regular-costs` | `getRegularCosts` | Owners, managers, accountant | Rent, wages, and everything that comes back by itself. |  |
| `GET /v1/roaster/:shop/numbers/regular-costs/:id` | `getRegularCost` | Owners, managers, accountant | One regular cost. |  |
| `POST /v1/roaster/:shop/numbers/regular-costs` | `saveRegularCost` | Managers, owners | A cost that comes back. A new amount from a later day leaves the weeks before as they were. |  |
| `DELETE /v1/roaster/:shop/numbers/regular-costs/:id` | `deleteRegularCost` | Managers, owners | Typed by mistake: gone from every week. |  |
| `POST /v1/roaster/:shop/numbers/papers` | `sendNumbersPaper` | Managers, owners | A photo or a PDF for a form, such as a certificate. The file itself is the body. |  |
| `POST /v1/roaster/:shop/numbers/receipts` | `sendReceipt` | Managers, owners | A photo or a PDF of a receipt. The file itself is the body. A computer reads it, and it waits for a yes. |  |
| `GET /v1/roaster/:shop/numbers/receipts/:id` | `getReceipt` | Owners, managers, accountant | What was read, the payment it may belong to, and the picture for an hour. |  |
| `POST /v1/roaster/:shop/numbers/receipts/:id/attach` | `attachReceipt` | Managers, owners | “Yes”, it belongs to this payment. |  |
| `POST /v1/roaster/:shop/numbers/receipts/:id/not-a-cost` | `receiptIsNoCost` | Managers, owners | This is no cost of the shop. The picture goes away. |  |
| `GET /v1/roaster/:shop/numbers/tax` | `getSalesTax` | Owners, managers, accountant | The lines for the state’s form. |  |
| `POST /v1/roaster/:shop/numbers/tax/filed` | `taxFiled` | Managers, owners | “I filed it.” The lines stay as they were that day. |  |
| `POST /v1/roaster/:shop/numbers/buyers` | `saveBuyer` | Managers, owners | Who buys wholesale: sells it on with a certificate, or drinks it. With an id it is changed. |  |
| `DELETE /v1/roaster/:shop/numbers/buyers/:id` | `deleteBuyer` | Managers, owners | Somebody who does not buy any more. |  |
| `GET /v1/roaster/:shop/numbers/buyers/:id/paper` | `getBuyerPaper` | Owners, managers, accountant | The certificate, for an hour. |  |
| `PUT /v1/roaster/:shop/numbers/buyers/:id/bought` | `setBought` | Managers, owners | What went to an office in one tax period. They drink it, so it is taxed. |  |
| `GET /v1/roaster/:shop/numbers/income-tax` | `getIncomeTax` | Owners, managers, accountant | What to put aside this week, and the four payments of a year. |  |
| `POST /v1/roaster/:shop/numbers/income-tax/aside` | `putAside` | Managers, owners | “I moved it.” **Once.** |  |
| `POST /v1/roaster/:shop/numbers/income-tax/paid` | `paidIncomeTax` | Managers, owners | One of the four payments of a year is made. |  |
| `GET /v1/roaster/:shop/numbers/year` | `getYear` | Owners, managers, accountant | What is in the folder for the accountant. |  |
| `GET /v1/roaster/:shop/numbers/year/:year/folder` | `getYearFolder` | Owners, managers, accountant | The tables of the folder for the accountant. |  |
| `GET /v1/roaster/:shop/numbers/everything` | `getEverything` | Owners, managers, accountant | All a shop has typed, sent, or sold here, as tables. It is theirs, also when they leave. |  |
| `PUT /v1/roaster/:shop/numbers/year/:year` | `saveYear` | Managers, owners | What only the owner knows: miles, and a room at home. |  |
| `PUT /v1/roaster/:shop/numbers/year/:year/shelf` | `countBags` | Staff, managers, owners | Bags on the shelf on the last day of a year. |  |
| `GET /v1/roaster/:shop/numbers/start` | `getStart` | Owners, managers, accountant | How far the set-up has come. |  |
| `GET /v1/roaster/:shop/numbers/start/answer` | `getFirstAnswer` | Owners, managers, accountant | What was kept last week, and how exact it is. |  |
| `GET /v1/roaster/:shop/numbers/start/beans` | `getBeans` | Owners, managers, accountant | What green costs, what the roaster takes, what a bag costs. |  |
| `PUT /v1/roaster/:shop/numbers/start/beans` | `saveBeans` | Managers, owners | Saves them. What was not touched stays a usual number. |  |
| `PUT /v1/roaster/:shop/numbers/coffees/:id/made-of` | `saveBlend` | Managers, owners | What a coffee is made of. The parts are one hundred percent. |  |
| `GET /v1/roaster/:shop/numbers/start/shop` | `getShopCosts` | Owners, managers, accountant | Rent, wages, power. |  |
| `PUT /v1/roaster/:shop/numbers/start/shop` | `saveShopCosts` | Managers, owners | Saves them. An empty row takes a cost away. |  |
| `GET /v1/roaster/:shop/numbers/typed-week` | `getTypedWeek` | Owners, managers, accountant | A week in a few numbers, with what is known already. |  |
| `PUT /v1/roaster/:shop/numbers/typed-week/:week` | `saveTypedWeek` | Managers, owners | Saves them. Twice or half of what is usual: it asks once (are_you_sure). |  |
| `POST /v1/roaster/:shop/numbers/nothing-sold` | `soldNothing` | Managers, owners | “We were closed.” A zero is a number, too. |  |
| `GET /v1/roaster/:shop/numbers/sources` | `getSources` | Owners, managers, accountant | Where the numbers come from, and what a sale costs at each place. |  |
| `PUT /v1/roaster/:shop/numbers/rates` | `saveRates` | Managers, owners | What a card costs, a box, free postage, and what cafés pay. |  |
| `PATCH /v1/roaster/:shop/numbers/setting` | `saveNumbersSetting` | Managers, owners | The floor for the bank, the part for income tax, how often the state wants a return. |  |
| `PUT /v1/roaster/:shop/numbers/let-us-look` | `letUsLook` | Owners | Lets one of us see these numbers until tonight, or ends it. |  |
| `GET /v1/roaster/:shop/numbers/alerts-about` | `getAlertsAbout` | Owners, managers, accountant | Who gets the review, and the floor of the bank. |  |
| `POST /v1/roaster/:shop/numbers/files` | `sendNumbersFile` | Managers, owners | A file from a store, a register or a roasting program, as it is. Up to 20 MB. |  |
| `GET /v1/roaster/:shop/numbers/files/:id` | `getNumbersFile` | Managers, owners | What is in a file, before anything of it counts. |  |
| `PUT /v1/roaster/:shop/numbers/files/:id/columns` | `setFileColumns` | Managers, owners | “Created at” is the date. An empty title: the file has no such column. |  |
| `POST /v1/roaster/:shop/numbers/files/:id/bring` | `bringFile` | Managers, owners | Everything in it that is not here yet. The same order never counts twice. |  |
| `DELETE /v1/roaster/:shop/numbers/files/:id` | `dropFile` | Managers, owners | Forgets a file that was not brought in. |  |
| `POST /v1/roaster/:shop/numbers/connections/shopify` | `connectShopify` | Managers, owners | The key of an app that the shop has made in its own Shopify account. We try it, and keep it only when it opens the orders. Else `why` says what is missing there. |  |
| `POST /v1/roaster/:shop/numbers/connections/square` | `askSquare` | Managers, owners | The page at Square on which the owner lets us read their orders. Nothing is connected before they say yes there. |  |
| `DELETE /v1/roaster/:shop/numbers/connections/:id` | `disconnect` | Managers, owners | We give the key back and stop reading. What came in stays. |  |
| `POST /v1/roaster/:shop/numbers/own-customers/known` | `whatIsKnown` | Managers, owners | A customer of the shop's own store asks what is known about them. The address stands in the body, so it is in no list of addresses. |  |
| `POST /v1/roaster/:shop/numbers/own-customers/forget` | `forgetCustomer` | Managers, owners | Name and address go at once. The sums stay, and nobody can say any more whose they were. |  |
| `POST /v1/roaster/:shop/numbers/bank/window` | `askBank` | Managers, owners | What the page needs to open the window of their bank. We never see the name or the password for it. |  |
| `POST /v1/roaster/:shop/numbers/bank` | `finishBank` | Managers, owners | The accounts that they have picked in it. None: they have closed it. |  |
| `GET /v1/roaster/:shop/numbers/bank` | `getBankPage` | Owners, managers, accountant | Payments that left the bank, and nobody has said what they were for. |  |
| `PUT /v1/roaster/:shop/numbers/bank/payments/:id` | `explainPayment` | Managers, owners | What it was for. The answer counts for the others of the same payee, too, and from now on. |  |
| `GET /v1/roaster/:shop/prepared` | `getTypedShop` | Owners | What we typed for them, to look through. |  |
| `POST /v1/roaster/:shop/prepared/lines/:line` | `markPreparedLine` | Owners | This line is right. |  |
| `POST /v1/roaster/:shop/prepared/page` | `keepOnlyPage` | Owners | Only the page, no orders: it is public from now on, and nothing is signed. |  |
| `POST /v1/roaster/:shop/prepared/no` | `letTypedShopGo` | Owners | They looked at it and do not want it. All of it is deleted, and the page in the directory stays as it was. |  |
| `POST /v1/roaster/:shop/prepared/opening` | `signAndOpen` | Owners | All of it is right: the page is public, the agreement is signed, and the shop opens on this day after our look. |  |

## Whoever claims a page, or comes back from another company

| Call | Name | Who | What | From one address |
| --- | --- | --- | --- | --- |
| `POST /v1/me/claims` | `startClaim` | Signed in | This page is mine, or I work there. |  |
| `POST /v1/me/claims/:id/email` | `sendClaimCode` | Signed in | Six numbers to the address on their website. Never to one that somebody typed. |  |
| `POST /v1/me/claims/:id/call` | `callForClaim` | Signed in | A voice reads six numbers to the public phone, now or when the shop opens. |  |
| `POST /v1/me/claims/:id/code` | `typeClaimCode` | Signed in | The six numbers. Five tries, fifteen minutes. |  |
| `POST /v1/me/claims/:id/word` | `lookForWord` | Signed in | Looks for our word on their website, right now. |  |
| `POST /v1/me/claims/:id/person` | `claimForPerson` | Signed in | Instagram, a visit, or the license. One of us looks. |  |
| `POST /v1/me/claims/papers` | `sendClaimPaper` | Signed in | A photo or a PDF of the license. The file itself is the body. |  |
| `POST /v1/me/connections/square` | `finishSquare` | Signed in | They come back from there with an answer in the address. It counts for twenty minutes, and only for the person who asked. |  |
| `POST /v1/me/prepared/:link` | `takePreparedShop` | Signed in | The first press: the shop belongs to them. Nothing of it is public yet. |  |

## Our own pages

| Call | Name | Who | What | From one address |
| --- | --- | --- | --- | --- |
| `GET /v1/admin/me` | `amIOneOfUs` | Signed in | Is this person one of us, and have they shown their passkey today? null: not one of us. |  |
| `GET /v1/admin/menu` | `getOurMenu` | Us | Who I am here, and how much waits behind each line of the menu. |  |
| `GET /v1/admin/day` | `getOurDay` | Us | How the day goes, and what needs one of us. |  |
| `GET /v1/admin/orders` | `listPayments` | Us | Payments, the ones with a problem first, then the newest. Finds a number, a name, an email, the last four of a card. |  |
| `GET /v1/admin/orders/:number` | `getPayment` | Us | One payment with all its orders, who paid it, and what happened. Also by the number of one of its orders. |  |
| `POST /v1/admin/orders/:number/refund/look` | `lookAtHandRefund` | Us | What would go back, and who pays which part. Changes nothing. |  |
| `POST /v1/admin/refunds/:id/paid` | `refundOtherWay` | Us | A refund came back because the card is closed, and one of us has paid it another way. The customer reads how. **Once.** |  |
| `POST /v1/admin/orders/:number/refund` | `refundByHand` | Us | The money goes back. The customer gets an email, and the log keeps who did it and why. **Once.** |  |
| `GET /v1/admin/customers` | `findCustomers` | Us | People by name, email or order. Without a word the ones who bought last. |  |
| `GET /v1/admin/customers/:id` | `getCustomer` | Us | One person: what we know, what they bought, and what we may do. |  |
| `POST /v1/admin/customers/:id/do` | `doForCustomer` | Us | Sign out everywhere, a copy of the data by email, stop or resume. The log keeps why. |  |
| `POST /v1/admin/customers/:id/points` | `changePoints` | Us | Adds or takes points by hand. **Once.** |  |
| `POST /v1/admin/customers/:id/delete` | `deleteCustomer` | Us, with every right | Deletes the account for them, the way they could do it themselves. |  |
| `POST /v1/admin/customers/:id/join` | `joinCustomers` | Us, with every right | The other account becomes part of this one: its orders, shelf, points, follows and addresses. It cannot be undone. |  |
| `POST /v1/admin/customers/:id/write` | `writeToPerson` | Us | A line from us. It starts a conversation, and they get it by email. **Once.** |  |
| `GET /v1/admin/letters` | `listLetters` | Us | What people wrote to us, the one that waits longest first. `done`: what is answered, the newest first. |  |
| `GET /v1/admin/letters/:kind/:id` | `getLetter` | Us | One letter: every line, what we need to know to answer it, and answers that could fit. |  |
| `POST /v1/admin/letters/talk/:id/answer` | `answerLetter` | Us | Our answer. They get it by email, too. `close`: nothing is left to say. **Once.** |  |
| `POST /v1/admin/letters/:kind/:id/done` | `finishLetter` | Us | A report about a page or a concern is settled. `answer` goes to whoever left an email. |  |
| `GET /v1/admin/answers` | `listAnswers` | Us | Answers that are ready to send, the most used one first. |  |
| `PUT /v1/admin/answers` | `saveAnswer` | Us | A new one, or another text for one that exists. |  |
| `DELETE /v1/admin/answers/:id` | `deleteAnswer` | Us | Nobody needs it any more. |  |
| `GET /v1/admin/problems` | `listOurProblems` | Us | Problems that are open, the ones that wait for us first, or the closed ones, the newest first. |  |
| `GET /v1/admin/problems/:id` | `getOurProblem` | Us | One problem: what was said, what could happen and what it would cost, and what this customer had before. |  |
| `POST /v1/admin/problems/:id/decide` | `decideReport` | Us | One of us decides. The customer reads the answer in the same email as the new bag or the refund. **Once.** |  |
| `POST /v1/admin/problems/:id/settle` | `settleDisagreement` | Us | One of us read both sides. If the shop was right, what it had paid comes back with the next payout. **Once.** |  |
| `GET /v1/admin/disputes` | `listDisputes` | Us | Payments that a customer took to the bank, the one that has to be answered first at the top. |  |
| `POST /v1/admin/disputes/:id/answer` | `answerDispute` | Us | Our one answer to the bank, in the words that one of us has read. **Once.** |  |
| `POST /v1/admin/disputes/:id/accept` | `acceptDispute` | Us | The customer keeps the money, and there is no second fee. **Once.** |  |
| `POST /v1/admin/disputes/:id/cost` | `putDisputeOn` | Us | Who carries a lost one. The shop: the sale of this order is undone in its next payout. **Once.** |  |
| `GET /v1/admin/quality` | `getOurQuality` | Us | How often something goes wrong, what, who paid for it, and at which roastery. |  |
| `PUT /v1/admin/quality/excused/:city/:day` | `excuseDay` | Us | A storm, or our servers were down: what was promised for this day counts for no shop of the city. |  |
| `DELETE /v1/admin/quality/excused/:city/:day` | `countDayAgain` | Us | This day counts after all. |  |
| `GET /v1/admin/batches/:id` | `getOurStop` | Us | A stopped roast: who found what, who has a bag, what is done and what is left to do. |  |
| `POST /v1/admin/batches/:id/tell` | `tellAboutStop` | Us | Everybody who has a bag gets the email, and the warning stands on the page of the shop. **Once.** |  |
| `POST /v1/admin/batches/:id/reopen` | `reopenOurStop` | Us | It was a mistake. The coffee can be sold again. |  |
| `POST /v1/admin/batches/:id/close` | `closeOurStop` | Us | The cause is found. |  |
| `POST /v1/admin/batches/:id/called` | `noteCall` | Us | One of us called who found it, or the shop. Or the shop told the health department. |  |
| `POST /v1/admin/problems/:id/stop` | `stopForReport` | Us | The roast of this bag is taken off sale, and everybody who has one hears it. **Once.** |  |
| `GET /v1/admin/boxes` | `listLostBoxes` | Us | Boxes that the mail lost or crushed: what can be claimed now, until when, and what they answered. |  |
| `POST /v1/admin/boxes/:id/sent` | `boxClaimSent` | Us | One of us filed the claim on the website of the mail. |  |
| `POST /v1/admin/boxes/:id/answer` | `boxClaimAnswered` | Us | What the mail paid, or null for a no. |  |
| `GET /v1/admin/listings` | `listOurListings` | Us | The directory, what needs one of us first. Also what somebody suggested, and what was taken down. |  |
| `GET /v1/admin/listings/:slug` | `getOurListing` | Us | One listing: its facts, who says that it is theirs, what they want to change, and who asked us to look at it. |  |
| `POST /v1/admin/listings` | `addOurListing` | Us | A new listing. Checked: it is public at once. Not checked: it waits as a draft. |  |
| `PUT /v1/admin/listings/:slug` | `saveOurListing` | Us | The facts of a listing that nobody owns. Checked: compared with their website today. |  |
| `POST /v1/admin/listings/:slug/remove` | `removeOurListing` | Us | Takes a page down. The name stays on our own list. Whoever asked for it hears it. |  |
| `POST /v1/admin/listings/:slug/put-back` | `putBackOurListing` | Us | A page that was taken down comes back as a draft, so somebody looks at it first. |  |
| `POST /v1/admin/listings/:slug/photos` | `addOurPhoto` | Us | A photo that we took, or that they gave us. The file itself is the body. |  |
| `DELETE /v1/admin/listings/:slug/photos/:id` | `removeOurPhoto` | Us | Takes a photo off a listing that nobody owns. |  |
| `POST /v1/admin/claims/:id` | `decideOurClaim` | Us | One of us compared the paper, read the message, or stood in the shop. |  |
| `POST /v1/admin/page-changes/:id` | `decidePageChange` | Us | A new name, address or phone of a shop. A no puts back what stood there. |  |
| `GET /v1/admin/places` | `getOurPlaces` | Us | The cities with their parts, for the form of a new listing. |  |
| `GET /v1/admin/suggestions/:id` | `getOurSuggestion` | Us | A roastery that somebody did not find, and the listings that it could be. |  |
| `POST /v1/admin/suggestions/:id` | `answerSuggestion` | Us | It is there already, under this address, or it does not belong here, and why. |  |
| `POST /v1/admin/listing-file/look` | `lookAtListingFile` | Us | What a list of ours would bring. The file itself is the body, and nothing is written down. |  |
| `POST /v1/admin/listing-file/bring-in` | `bringInListingFile` | Us | Brings in the new ones as drafts. Nobody sees them before one of us has compared them. |  |
| `GET /v1/admin/listing-activity` | `getListingActivity` | Us | Roasteries that do not sell here, the one that most people asked for first. |  |
| `GET /v1/admin/listing-activity/:slug` | `getOurLead` | Us | What stands in an email to one roastery. One of us sends it from their own inbox. |  |
| `POST /v1/admin/listings/:slug/contacts` | `noteContact` | Us | We wrote, called, or came by. So nobody hears the same thing twice. |  |
| `GET /v1/admin/roasteries` | `listOurShops` | Us | Every shop with its plan, its orders of thirty days, how many were on time, and its problems. |  |
| `GET /v1/admin/roasteries/:slug` | `getOurShop` | Us | One shop: what it sent us, what is missing, its fees, its notice, and what we did before. |  |
| `POST /v1/admin/roasteries/:slug/devices/:id/ring` | `ringAtShop` | Us | Lets a tablet of a shop ring once, while its owner is on the phone with us. |  |
| `POST /v1/admin/papers/:id` | `decidePaper` | Us | A license is right, and holds until this day, or it is not, and why. |  |
| `POST /v1/admin/roasteries/:slug/opening` | `answerShopOpening` | Us | Yes, it opens on its day, or what has to change first. The owner reads exactly this. |  |
| `PUT /v1/admin/roasteries/:slug/plan` | `setShopPlan` | Us, with every right | Another fee plan from a day on. A dearer one needs 30 days after our letter. |  |
| `POST /v1/admin/roasteries/:slug/hold` | `holdShop` | Us | No new orders. The owner reads why. What is paid goes on. |  |
| `POST /v1/admin/roasteries/:slug/release` | `releaseShop` | Us | New orders again, unless a rule stops them for another reason. |  |
| `POST /v1/admin/roasteries/:slug/notice` | `endWithShop` | Us, with every right | We end the work with a shop, 30 days after our letter, or at once if somebody could be hurt. |  |
| `POST /v1/admin/roasteries/:slug/steps` | `doForShop` | Us, with every right | Takes our notice back, takes a page back that somebody should not have, or lets a shop come back. |  |
| `GET /v1/admin/fees` | `getOurFees` | Us | The fee plans with what is coming, the places for early partners, and who has signed the agreement. |  |
| `POST /v1/admin/fee-plans` | `addFeePlan` | Us, with every right | A plan with a name of its own. A shop gets it on its own page. |  |
| `PUT /v1/admin/fee-plans/:family` | `changeFeePlan` | Us, with every right | Another name, or other rates. Lower ones count at once, higher ones 30 days after our letter to every shop that has the plan. |  |
| `POST /v1/admin/fee-plans/:family/take-back` | `takeFeeBack` | Us, with every right | A higher fee that we have announced does not come. Every shop that heard of it hears that, too. |  |
| `DELETE /v1/admin/fee-plans/:family` | `deleteFeePlan` | Us, with every right | Only one that no shop ever had. |  |
| `GET /v1/admin/fees/try` | `tryOrder` | Us | One order as this shop would sell it on that day: what it gets, and what stays with us. |  |
| `POST /v1/admin/agreements/text` | `sendAgreementText` | Us, with every right | The full text as a PDF. The file itself is the body. It counts when a version names it. |  |
| `POST /v1/admin/agreements` | `addAgreement` | Us, with every right | A new version of the agreement. Every shop hears 30 days before what is different, reads it and signs again. |  |
| `POST /v1/admin/agreements/:version/take-back` | `takeAgreementBack` | Us, with every right | A mistake in the new text: before its first day, and before anybody has signed it. |  |
| `GET /v1/admin/discount` | `getOurDiscount` | Us | The discount on a first order at a roaster: what counts now, what comes, and what it cost us in 30 days. |  |
| `PUT /v1/admin/discount` | `setOurDiscount` | Us, with every right | On, at this amount, from this day until this one. Orders from before keep what they got. |  |
| `POST /v1/admin/discount/stop` | `stopOurDiscount` | Us, with every right | Off from now on. A checkout that is open keeps what stood there. |  |
| `GET /v1/admin/points` | `getOurPoints` | Us | The rules for points, what comes, how many are out there, and what 30 days cost us. |  |
| `PUT /v1/admin/points` | `setOurPoints` | Us, with every right | Other rules from a day on. When somebody loses by them, everybody who has points gets our letter 30 days before. |  |
| `POST /v1/admin/points/stay` | `takeBackOurPoints` | Us, with every right | The rules that were announced do not come. Whoever had our letter hears it. |  |
| `GET /v1/admin/staff` | `getOurStaff` | Us | Everybody who may open our own pages, and since when each has a passkey. |  |
| `POST /v1/admin/staff` | `addStaff` | Us, with every right | Somebody new. They sign in with a code by email and set up their passkey. |  |
| `PUT /v1/admin/staff/:email` | `changeStaff` | Us, with every right | Another name, or other rights. Somebody with all of them always stays. |  |
| `DELETE /v1/admin/staff/:email` | `removeStaff` | Us, with every right | Not one of us any more, from this minute on. |  |
| `POST /v1/admin/staff/:email/forget-passkey` | `forgetStaffKey` | Us, with every right | Their device is lost. Every key of theirs goes and every session ends. Nobody does this for themselves. |  |
| `GET /v1/admin/log` | `getOurLog` | Us | Who of us changed what, the newest first. Nobody can edit or delete it. |  |
| `GET /v1/admin/switches` | `getSwitches` | Us | What is on, and for what is off: who, when and why. |  |
| `PUT /v1/admin/switches/:key` | `flipSwitch` | Us, with every right | On or off, at once. Off says why. |  |
| `PUT /v1/admin/banner` | `setBanner` | Us, with every right | One line at the top of every page of the shop. null: it goes. |  |
| `PUT /v1/admin/oldest-app` | `setOldestApp` | Us, with every right | Apps that are older are asked to update before they order. |  |
| `GET /v1/admin/mistakes` | `listMistakes` | Us | What our own programs could not do in the last 30 days: where, what they said, how often. The open ones first. |  |
| `POST /v1/admin/mistakes/:id/fixed` | `fixMistake` | Us | It is fixed. If it comes back, it is open again and we hear of it once more. |  |
| `GET /v1/admin/businesses` | `listOurBusinesses` | Us | Cafés and offices that buy here, and the invoices of ours that they have not paid. |  |
| `GET /v1/admin/how-it-goes` | `getHowItGoes` | Us | The numbers that say whether Eight Blocks works: orders and new people week by week, and five shares with their marks. |  |
| `GET /v1/admin/money` | `getOurMoney` | Us | What we hold, what goes out, what is ours, the entries, and whether the payment company says the same. |  |
| `POST /v1/admin/money/days/:day/settle` | `settleBooks` | Us, with every right | One of us found out why a day differs. When no day is open any more, the payouts go on. |  |
| `GET /v1/admin/ledger` | `getLedger` | Us | Every entry of one month, for the accountant. |  |
| `GET /v1/admin/cities` | `getCities` | Us | Every city with its numbers and what it still lacks, the sales tax of the towns, and the days without mail. |  |
| `POST /v1/admin/cities` | `addCity` | Us, with every right | Planned at first: nobody sees it, and we can type listings into it. |  |
| `PUT /v1/admin/cities/:slug` | `changeCity` | Us, with every right | Its name, its middle, where its shops ship, and who sends the sales tax to the state. |  |
| `PUT /v1/admin/cities/:slug/rules/:rule` | `setCityRule` | Us, with every right | One number. It counts for everything that begins from now on. Orders keep the rules of their day. |  |
| `PUT /v1/admin/cities/:slug/soon` | `announceCity` | Us, with every right | “Opening soon” on the page where people choose their city, or not any more. |  |
| `POST /v1/admin/cities/:slug/open` | `openCity` | Us, with every right | Everybody can see it from now on. Whoever waited for it gets one email. |  |
| `POST /v1/admin/tax-towns` | `lookedUpTown` | Us | Somebody has looked a town up at its state: the same rates, or others from a first day on. |  |
| `POST /v1/admin/mail-holidays` | `addMailHolidays` | Us | Days on which no mail comes. No page promises a box for one of them. |  |
| `DELETE /v1/admin/mail-holidays/:on` | `removeMailHoliday` | Us | It was typed in by mistake. |  |
| `POST /v1/admin/terms` | `announceTerms` | Us, with every right | Everybody with an account hears what is different in our terms or our privacy page, 30 days before. |  |
| `POST /v1/admin/terms/take-back` | `takeTermsBack` | Us, with every right | Everything stays as it is after all. Everybody who had our letter hears that, too. |  |
| `POST /v1/admin/prepared` | `prepareShop` | Us | We were there and type the shop in, on a copy of its page. Nothing of it is public. |  |
| `GET /v1/admin/prepared/:slug` | `getPreparedShop` | Us | How far the shop is that we type in, and whether its owner has opened it. |  |
| `PUT /v1/admin/prepared/:slug` | `savePreparedShop` | Us | Save and finish later: whom it is for, and our line to them. |  |
| `POST /v1/admin/prepared/:slug/send` | `sendPreparedShop` | Us | One email with one button, for the owner. Another address makes the button of the older email useless. |  |
| `POST /v1/admin/prepared/:slug/forget` | `forgetPreparedShop` | Us | Deletes everything we typed. The page in the directory stays as it is. |  |

## Programs

| Call | Name | Who | What | From one address |
| --- | --- | --- | --- | --- |
| `GET /v1/calendars/:token` | `readCalendar` | Everybody | The days of the plan for a calendar program: dates and names, never an amount. |  |
