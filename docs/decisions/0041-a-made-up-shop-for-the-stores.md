# 0041 A made-up shop for the people who try our apps

December 2026.

**Why.** Before an app goes out, somebody at Apple and somebody at Google open it and try what it does. The app for roasteries is empty for everybody who does not belong to a shop, and [Apple wants an account for such a case](https://developer.apple.com/app-store/review/guidelines/) (2.1 a). They cannot read an email of ours, and they must not press “We cannot make it” at a real order.

**What.** One shop that does not exist, Sample Street Coffee, in a city that nobody else sees. Two addresses belong to it, `apple-review@` and `google-review@` at our own domain, and both sign in with the same six digits each time (`APP_REVIEW_CODE`). Whoever signs in there leads this shop, and has two orders of their own in the app for customers, one of them ready at the counter.

- Each night it is as it was on the day before: the same coffees, and nine orders of a new day, a roast, boxes, a question with a deadline.
- For our books its orders are test orders (`orders.is_test`), so no number of ours and no standing knows them. Only its own pages show them like any others (`is_sample`, and `isOwnTest` in core).
- No letter, no notice to a stranger and no label ever leaves it. Its people have addresses at `.invalid`, which nobody can own, and a label says “Test”.
- Without `APP_REVIEW_CODE` there is no such shop, and the two addresses are addresses like any other.
- Whoever deletes the account to see how that goes gets it back with the next sign-in.

**We also looked at**

- *A name and a password only for them.* Then there would be a second way to sign in, which we would have to guard forever.
- *A switch in the app that plays everything* (“Try it with sample data”). It would not be the app that people get, and Apple asks for permission before it takes such a thing.
- *A real shop of ours.* Then its numbers stand in ours, and somebody at Apple could write to a real customer.

**What follows.** The six digits stand at two places: at the API, and in the forms of the two stores ([`STORES.md`](../STORES.md), part 3). They open nothing but this shop. Another number there means another number in the forms.
