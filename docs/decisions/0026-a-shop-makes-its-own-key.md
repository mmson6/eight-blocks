# 0026 A shop makes its own key for Shopify

December 2026. Accepted. It replaces what 0022 says about Shopify. Square and the bank stay as they are.

**What.** A shop that wants its Shopify orders in its numbers makes an app of its own in its own Shopify account, five steps on Web 18.13, and gives us the ID and the secret of it. With them we ask Shopify for a key that lives for a day, and read the orders with that.

**Why we changed our mind.** 0022 wanted one public app for all shops. Then we read the rules for such apps word by word:

- It has to be installed from Shopify's own pages, and may not ask for the address of a store (2.3.1). Our page asked for exactly that, so the review would have said no.
- It has to live inside of Shopify's admin (2.2), ask from fixed addresses (3.1.3), and give the reviewer an account without a code by email (4.5.5).
- “Marketplaces” stand among the services that are not allowed without approval (1.1), and an app that works with a register outside of Shopify is not accepted at the moment (1.1.8). We are a marketplace, and we read Square.
- When a store takes the app out, everything from there has to be gone within 30 days (API terms, 6.2.3), the sums in the owner's own review, too.

That is weeks of work, and then a wait for an answer that is probably no. An app that a shop makes for its own store needs none of it. Nobody reviews it, customer data is allowed with one press, and people at Shopify name this way themselves when a service outside wants to read a store.

**What else we looked at.**

- *One app of ours for each shop.* Shopify's program forbids it as long as the apps are copies of each other.
- *Only files.* They work and stay. But two minutes every week are more than five minutes once.

**What follows.**

- 0022 said that few owners would make an app and copy a secret. That is still so. So the page has five short steps in the words of Shopify's own buttons, tries the key before it keeps it, says in plain words what is missing there, and we offer to go through it together.
- The button is there from the first day. No account of ours, no fee, no waiting.
- Shopify does not pass on any more what customers of a store ask. They ask the shop, and the shop finds the answer on its own page (Web 15.7), for names from a file as well.
- When a shop changes the secret or takes the app out, we hear it at the next hour and write once (5.83).
- When hundreds of shops use it, the public app is worth another look.

Read on December 26, 2026: [App Store requirements](https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements), [ways to give out an app](https://shopify.dev/docs/apps/launch/distribution), [API terms](https://www.shopify.com/legal/api-terms), [making an app in the Dev Dashboard](https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard), [the key of a shop's own app](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant), [customer data](https://shopify.dev/docs/apps/launch/protected-customer-data), what people at Shopify say about [one app for each shop](https://community.shopify.dev/t/unlisted-shopify-app-review-required-before-installation/33101) and about [a shop's own app for a service outside](https://community.shopify.dev/t/how-to-use-shopify-s-api-with-custom-app-changes/24852).
