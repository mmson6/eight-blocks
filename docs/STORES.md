# The store pages

The words and the answers for App Store Connect and the Google Play Console, ready to copy. Parts 1 to 6 are for the app for customers, part 7 is for the app for roasteries. Written on December 30, 2026, from what the code does. **Whoever sends them in is responsible for them**, so Mike and the lawyer read the parts about privacy once. If the app keeps something new one day, this page changes with it.

Both stores: only in the United States, free, no ads, nothing sold inside the app that is not a real thing.

## 1. The words

| Where | At most | Text |
| --- | --- | --- |
| Name (both) | 30 | `Eight Blocks` |
| Subtitle (Apple) | 30 | `Fresh from roasters near you` |
| Short description (Google) | 80 | `Fresh coffee from roasters near you. Pick it up, or have it shipped.` |
| Words to be found by (Apple, never shown) | 100 | `coffee,beans,roaster,roastery,specialty,espresso,pour over,drip,decaf,local,brew,grind,single origin` |
| Kind | | Food & Drink. Apple's second one: Shopping |
| Help, on the web | | `https://eightblocks.market/help` |
| Privacy | | `https://eightblocks.market/privacy` |
| Copyright (Apple) | | `2027 Eight Blocks LLC` |

“Eight Blocks Coffee” is never written, and no digit 8 (`NEEDS_MIKE.md`, part 2).

**The long text, for both.**

```
Every bag shows the day it was roasted, or the day it will be.

Eight Blocks is where the roasters around you sell their coffee. You see who roasts this week, order until the evening before, and pick your bag up at the shop a day later. Or have it shipped.

FIND ONE YOU LIKE
Three questions about your taste, and you see three coffees that fit. Or look around by roaster, by roast day, or on the map.

ONE BAG FOR ALL OF THEM
Buy from several roasters at once and pay once, with Apple Pay, Google Pay or a card. You can buy without an account.

PICK IT UP IN A MINUTE
Your phone tells you when your coffee is ready. Tap “I am here”, and they hear it at the counter. No signal down there? Your name and a code are on your phone all the same. No time? Send a friend.

KNOW YOUR SHELF
Your coffee stands on a shelf in the app: how old it is, when it tastes best, and about how many cups are left. Before it runs out you hear which roast is still in time.

BREW IT WELL
Guides with a timer for pour-over, French press, espresso and cold brew, and the roaster’s own where there is one. Say how it was, and the next cup starts from there.

WHEN SOMETHING IS WRONG
The wrong grind, a torn bag, a box that never came: say so in the app. In most cases you choose a new bag or your money back, right there.

Which cities are open stands in the app. If yours is not, it tells you once, on the day it is.
```

On Google Play leave “Apple Pay” out, and on the App Store “Google Pay”. Each store asks for that.

**What is new in this version**, for the first one: `The first version. If something is odd, write to us in the app: You, Help, Write to us.`

## 2. The pictures

A flow takes them from a simulator, with a made-up shop and made-up people (`apps/mobile/flows/pictures.yaml`). Five are enough: Today with a fresh bag, a coffee, the code at the counter, the shelf, the timer. Each gets one line above it:

1. `Your coffee, today`
2. `Roasted this week, near you`
3. `Show the code. That is all`
4. `Know when it tastes best`
5. `A timer that tells you when to pour`

Apple wants them from the largest iPhone and the largest iPad, Google from a phone and two sizes of tablets, and besides that a wide picture of 1024 × 500 and the icon in 512 × 512. The sizes stand beside each field there.

From April 2027 there is more: Apple asks for the same pictures from its folding [iPhone Duo](https://developer.apple.com/help/app-store-connect/release-notes/) each time, and Google takes [no app that leaves an unfolded screen empty](https://developer.android.com/blog/posts/google-play-adaptive-quality-standards). The flow is the same there. Our pages stand in the middle of a wide screen and lists get a second column, so nothing has to be drawn anew.

## 3. For the people who look at the app before it goes out

Apple: “App Review Information”. Google: “App access”, with “All or some functionality is restricted”.

```
You can use the whole shop without an account: open the app, choose an area, open a coffee, put it into the bag.

Orders, the shelf and regular orders need an account. There is no password: we send six digits by email. For you the digits are always the same. Tap your picture at the top right, then "Sign in or join", then "Continue with email", and type

    apple-review@eightblocks.market        (on Android: google-review@eightblocks.market)

The six digits stand in the field for the password of this form. In this account two orders of a made-up shop are waiting, one of them ready at the counter.

Please do not pay for a real order: small roasteries roast each one by hand. If you did, open the order and tap "Cancel order". The money goes back at once.

We sell coffee beans, a physical product, so payment is by card, Apple Pay or Google Pay (guideline 3.1.3(e)).

Deleting an account: your picture, "Settings", "Privacy", "Delete my account".

The app asks for the location only after a tap on "Use my location", and only finds the closest neighborhood on the phone itself. It asks for the camera to read the label of a coffee bag, which also happens on the phone.
```

**User name and password** in their form: the address above, and the six digits of `APP_REVIEW_CODE` (`.env.example`). You make the digits up, set them at the API of the real site, and type them into both forms. They open nothing but a made-up shop, which is new each morning ([0041](decisions/0041-a-made-up-shop-for-the-stores.md)).

## 4. Apple: “App Privacy”

**Do you or your partners use data to track people?** No.

| Kind (Apple's word) | What it is here | Belongs to a person | What for |
| --- | --- | --- | --- |
| Name, Email Address, Physical Address | The account, the pickup, the box | Yes | App Functionality |
| Phone Number | Only after “This could make somebody ill”, so that we can call | Yes | App Functionality |
| Payment Info | Typed into the sheet of Stripe. We see the last four digits | Yes | App Functionality |
| Purchase History | The orders. The shelf and “Buy again” come from them | Yes | App Functionality, Product Personalization |
| Coarse Location | The city from which somebody signed in, for the list of devices. The position of the phone never leaves it | Yes | App Functionality |
| Photos or Videos | The photo of a wrong or broken bag | Yes | App Functionality |
| Customer Support | What somebody writes to us or to a roastery | Yes | App Functionality |
| Other User Content | Notes about a coffee, the note with a gift, the answers about taste | Yes | App Functionality, Product Personalization |
| User ID | The number of the account, and the public half of a passkey | Yes | App Functionality |
| Device ID | The addresses at Apple under which a phone gets our notices, and hears that its lock screen or a card in its wallet has changed | Yes | App Functionality |
| Product Interaction | Stripe looks at how its card sheet is used, to find fraud ([Stripe](https://support.stripe.com/questions/stripe-mobile-sdk-privacy-details)). We count how often the page of a roastery is opened, without saying by whom | Yes, because of Stripe | App Functionality, Analytics |
| Crash Data, Other Diagnostic Data | On which page something broke, and what the program said. Can be switched off in the app | No | App Functionality |

Everything else on their list: not collected. What each word means: [Apple](https://developer.apple.com/app-store/app-privacy-details/).

**Encryption** is answered in the app itself: only what every phone has.

**Age.** All questions about violence, fear, gambling, medicine and so on: none. People can write to us and to a roastery, and not to each other. No open web pages. That makes 4+. That somebody has to be 18 to buy stands in the terms.

**Accessibility** (a voluntary part of the page): VoiceOver, larger text, dark, enough contrast, less motion, and signs that do not need a color. Tick each only after part 7 of `MOBILE.md` was done with it.

## 5. Google: “Data safety” and the other forms

**Does the app collect or share data?** Yes, it collects. **All of it encrypted on the way?** Yes. **Can people ask for deletion?** Yes: `https://eightblocks.market/account/delete`, also without the app.

**Shared with others?** No. Google does not call it sharing when a company works for us (Stripe, the mail, the servers), or when somebody does it on purpose (a gift, a message to a roastery) ([Google](https://support.google.com/googleplay/android-developer/answer/10787469)). A roastery gets the name and the order because the customer buys from it.

| Kind (Google's word) | Needed or chosen | What for |
| --- | --- | --- |
| Name, Email address, User IDs, Address | Needed for an order, except the address for a pickup | App functionality, Account management |
| Phone number | Chosen | App functionality |
| User payment info | Needed for an order. Stripe keeps it | App functionality, Fraud prevention |
| Purchase history | Needed | App functionality, Personalization |
| Approximate location | Needed for an account: the city of each sign-in | Fraud prevention, security, and compliance |
| Photos | Chosen | App functionality |
| Other in-app messages, Other user-generated content | Chosen | App functionality |
| App interactions | Needed (Stripe, Google's map, Google's reader of labels) | Analytics, Fraud prevention |
| Crash logs, Diagnostics | Chosen for ours. Google's map and reader tell Google how well they work, on what kind of phone ([map](https://developers.google.com/maps/documentation/android-sdk/play-data-disclosure), [reader](https://developers.google.com/ml-kit/android-data-disclosure)) | Analytics |
| Device or other IDs | Needed: the address for our notices and widgets, a number for one installation at Google and at Expo | App functionality, Analytics |

| The other forms | Answer |
| --- | --- |
| Ads | None |
| Who it is for | 18 and older |
| Content rating | A shop. No violence, no strong words, nothing to gamble, no place where people write to each other in public. It sells real things |
| News, government, health, finance | None of them |
| Special permissions | None. The app asks for the camera, the approximate location and the notices |
| Advertising ID | Not used |

## 6. Questions for the lawyer

- [ ] Somebody reports that they felt ill after a coffee. Google has a kind “Health info: symptoms”. We think it is a message to our help, and leave the kind out. Right?
- [ ] The part “If you use our app” of the privacy page is new
- [ ] A person under 18 may use the account of a parent (`/terms`). Both stores are told “18 and older”

## 7. The app for roasteries

An app of its own, because it is for other people. Also only in the United States, free, no ads, and nothing is sold in it. The forms are the same, so here stands only what is different.

| Where | At most | Text |
| --- | --- | --- |
| Name (both) | 30 | `Eight Blocks for Roasters` |
| Under the icon | 12 | `EB Roasters`. Both stores want it to be like the name above. If one of them does not take it, the whole name stands there, and a phone cuts it off |
| Subtitle (Apple) | 30 | `Orders, roasts and your shelf` |
| Short description (Google) | 80 | `For roasteries on Eight Blocks: orders, roast plans, pickups and your numbers.` |
| Words to be found by (Apple) | 100 | `coffee,roastery,roaster,orders,pickup,green,batch,roast log,wholesale,labels,shop,counter,tablet` |
| Kind | | Business. Apple's second one: Food & Drink |
| Help, privacy, copyright | | The same as in part 1 |

**The long text, for both.**

```
For the people who roast and sell on Eight Blocks.

WHO IS AT THE COUNTER
Somebody presses "I am here", and your tablet rings with their name, their coffee and its color. One tap, and the bag is handed over.

WHAT TO ROAST
Every coffee of the day with its batches, as large as you need it beside the roaster. Weigh what goes in and what comes out, and see at once when a batch lost more than usual.

PACK WITHOUT A LIST
The bags in the order in which you grind. Tick them off with several people at once. Stickers and shipping labels go to any printer in your Wi-Fi.

ON A TABLET IN THE SHOP
A tablet that belongs to the shop stays at the counter, at the roaster or at the packing table. It shows no amounts, and it stays when somebody leaves.

SOLD OUT, A NEW PRICE, A NEW COFFEE
Done in ten seconds, with a photo of the label.

YOUR WEEK
What came in, what you kept, and three things that are worth doing. A photo of a receipt is enough for a cost.

IT ALSO WORKS WITHOUT A SIGNAL
What you tap in the cellar goes out by itself as soon as there is one.

You need a roastery on Eight Blocks. It costs nothing to begin: eightblocks.market/roasters
```

**The pictures.** `apps/roasters/flows/pages.mjs` opens every page of a made-up shop in a simulator, and the run “Native” keeps a picture of each. Five are enough, on a phone and on a tablet: `today`, `order`, `weigh`, `pack`, `week`. The lines above them: `Who is here, by name`, `Everything about one order`, `The next weight, as large as you need it`, `Packed in the order in which you grind`, `What your week left you`.

**For the people who look at it before it goes out**

```
This app is for people who work at a coffee roastery that sells on our marketplace. You need an account that belongs to a shop, so we made one for you. There is no password: we send six digits by email, and for you they are always the same.

Open the app, tap "Continue with email" (on an iPad: "Email", under "Mine"), and type

    apple-review@eightblocks.market        (on Android: google-review@eightblocks.market)

The six digits stand in the field for the password of this form.

You lead a made-up shop with orders of today. Please press everything: nothing in it is real, nobody gets a message, and tomorrow it is as it was. Hand over the order of "Dana K." under Orders, weigh a batch under Roast, take a coffee off sale under Coffees.

A tablet of the shop (first page: "The shop's") is let in by somebody who leads the shop, with their own phone. To see it, sign in on it as above, open your picture and tap "Give this iPad to the shop".

Money: shops pay us a share of what they sell. We take it from what we pay out to them, never in the app. The app sells nothing.

Deleting the account: your picture, "Your account", "Delete my account".

Sound: the app rings when a customer is at the counter. It asks for the camera to read codes, labels and receipts, and for Face ID before it shows amounts, if the owner wants that.
```

**Apple: “App Privacy”.** Tracking: no. What it collects about whoever uses it: Name, Email Address, User ID, Device ID, Photos or Videos (of a coffee or a receipt), Other Financial Info (what the shop earns and pays, only for its owner and its managers), Customer Support, Crash Data, Other Diagnostic Data. All of it for “App Functionality”, all of it belongs to a person except the last two. No location, no payment info, no purchases.

**Google: “Data safety”.** Name, Email address, User IDs, Other financial info, Photos, Other in-app messages, Crash logs, Diagnostics, Device or other IDs. Collected, encrypted, not shared, for App functionality. Who it is for: 18 and older. A tablet of the shop needs no account, so a barista of 16 can use it.

| The other forms of Google | Answer |
| --- | --- |
| Special permissions | None. The app asks for the camera and the notices |
| Foreground service, exact alarms, full screen notices | Not used |
| App access | “All functionality is restricted”, with the text above |
