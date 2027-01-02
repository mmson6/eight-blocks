# 0033 The shelf is worked out when somebody looks, and a phone hears from us directly

December 2026. Part of the plan for the mobile app that Mike accepted on December 28.

## The coffee at home

**What.** Everything somebody bought here stands on their shelf by itself, with its age, its best days and what is left (App 6.1 to 6.15). Nothing is written for it. A row in `shelf_bag` begins when somebody touches the shelf: they count cups, finish or freeze a bag, brew with the timer, or put a bag from somewhere else beside it. What is in a bag today is worked out from the last time somebody counted: a day’s cups come off the oldest roast (`packages/core/src/shelf/bag.ts`). The website’s “Your Guji runs out around Wednesday” uses the same function, so both always say the same.

Before one bag changes, every open bag is written down as it is that day. Otherwise a tap on one bag would change what was drunk from the others in the last weeks.

**We also looked at**

- *A job that takes cups off every night*, as the plan of 2026 had it. It writes a row for each bag of each customer every night, also of the many who never open the app, and a night on which it does not run is wrong forever. Worked out, there is nothing to repair.
- *Asking people to put their bags on the shelf.* Nobody does that twice.

**What follows.** Coffee does not get older in the freezer, so its days there do not count. A bag that has been empty for a week leaves the shelf by itself. A roast that nobody should drink is not on it.

## Notices

**What.** Our worker talks to Apple and to Google directly (`packages/adapters/src/services/push.ts`), each over its own plain HTTP address, with a key that we sign with. No company in between, and no library of theirs on our server. A notice is written where its email is written, from what is true at that moment (`packages/backend/src/mail`), and goes through the same quiet hours and the same “only once”. It says no amount, no address and no note: a lock screen can be read by everybody who walks past.

News about an order is on, everything else is off until somebody asks for it, as both stores want it. News about an order goes both ways, phone and email. What only interests goes to the phone instead of the email, if a phone shows it **(proposed)**.

A phone belongs to a sign-in (`device.session_id`). When that ends, also from somewhere else, its notices end.

**We also looked at**

- *Expo’s own push service.* One address for both phones, for free. But it would read every notice of every customer, it is one more company in our privacy policy, and it is one more thing that can be down on the morning when a roast is stopped.
- *Firebase for both.* The same, with Google in the middle for iPhones, and its library in the iPhone app.

**What follows.** Mike needs an Apple key with “Apple Push Notifications service” switched on, and a Firebase project for Android (`NEEDS_MIKE.md`, part 11). Until both are there, everything is an email, as today.
