# 0031 How the app signs in and pays

December 2026. Accepted with the plan for the mobile app.

**What.** The app asks the same calls as the website, with the same cookie, and pays through the same checkout. Four things are different, because a phone is no browser.

- **It says who it is.** `x-app: iphone 1.0.0` on every call. A phone has no page, so it sends no `Origin`. The server gives the sign-in library our own in its place, but only to a call that has `x-app` and no `Origin`. No page of somebody else can send that: before it may, a browser asks us, and we do not answer.
- **Apple and Google know the app by another name than the website.** Their letters are taken for both names (`APPLE_APP_ID`, `GOOGLE_APP_CLIENT_IDS`).
- **The card sheet is the one of Stripe,** with our colors. It closes with the secret of the payment, so `pay` answers it in every state, and not only when the bank asks something.
- **Apple Pay in the bag is one press.** The phone gives the server a payment method (`pm_…`), and no confirmation token. The server looks at it the same way: the $3.00 of a first order are for one card once. It takes one only from Apple Pay and Google Pay, so that nobody sends the kept card of somebody else.

**Why.** One way to sign in and one way to pay means one place for the rules, and one place for a mistake. An app that has its own way in is a second door that somebody has to watch.

**We also looked at**

- *A key for each phone in place of a cookie.* Then “sign out everywhere”, the list of devices and the time a sign-in lasts would each exist twice.
- *The library of the sign-in inside the app.* It brings its own store, its own words and a second list of calls, for five calls that we have anyway.
- *Our own card fields.* Card numbers would touch our code, and with that a yearly check that costs more than the app.

**What follows.** An answer of `pay` has one field more, so a test looks at the part that it means. When a new way to pay is switched on at Stripe, `isWallet` in `packages/adapters/src/services/stripe.ts` decides whether the app may bring it in one press.
