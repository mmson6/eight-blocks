# 0023 Everything in one place

December 2026. Accepted. It replaces the plan to put the website on Vercel.

**What.** The website, the API and the worker run at Fly.io in one region (`iad`), the database beside them at Neon (`aws-us-east-1`), files at Cloudflare R2. Only the website has an address on the internet. The API is reached over the private network, and everything from outside comes through the website: pages, calls of the browser, and the webhooks of Stripe, EasyPost, Resend and Shopify.

**Why.**

- *Files.* A shop may send an invoice of 10 MB or a list of 20 MB, and the website passes it on to the API. At Vercel a request that goes through the proxy of a site may be [4 MB](https://vercel.com/docs/routing-middleware) (read on December 26, 2026). There are ways around it, and each of them opens the API to the internet or cuts files into pieces.
- *Distance.* A page asks the API two to six times, and each call asks the database 10 to 100 times, one question after the other. All of that has to happen in one building.
- *One less account.* Vercel is for businesses from $20 a month, a small machine at Fly.io costs [$3.69](https://docs.fly.io/about/pricing).
- *What nobody can reach, nobody can attack.* The phone app will need an address for the API. Then it gets one, with its own limits.

**What else we looked at.**

- *Vercel with uploads straight to the API or to R2.* A second way in, with its own signatures and rules about other websites, for one kind of button.
- *Everything in one process.* The website could call the use cases without an API. Then the phone app would need a second door to the same rules, which is what `0006` avoids.

**What follows.**

- `Dockerfile` makes both images. The website is the small server that Next makes (`output: "standalone"`), and the browser tests run against exactly that.
- The host writes who calls into `fly-client-ip`. The website reads that one header and passes it on in a word of our own (`x-visitor-address`), because every proxy in between changes `x-forwarded-for`, and its first entry is whatever a visitor has written there.
- Nothing here depends on Fly.io: two images and a PostgreSQL run anywhere. Moving the website to a host with servers around the world is worth a look once many customers live far from Virginia.
