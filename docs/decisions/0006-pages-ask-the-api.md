# 0006 Pages ask the API, nothing else

December 2026. Accepted.

**What.** The website has no database and no rules. A page asks the API while it is made on the server, a button asks it from the browser over the same address (`proxy.ts` passes `/v1` on). No Server Actions. The cache of Next is off for everything that belongs to a person or to the next hour.

**Why.** The mobile app will ask the same calls. A rule that lives in a page would have to be written again for it, and would be another one after a while. A roast closes at a minute, so a page from a cache would offer it afterwards.

**We also looked at** Server Actions (a second kind of API that only the website can use) and Next’s Cache Components (off until we have measured a page that is too slow).

**What follows.** The browser knows one address, so the cookies stay ours. What the API sends is made for pages: `allowedActions`, sentences only where a rule decides them, amounts as cents.
