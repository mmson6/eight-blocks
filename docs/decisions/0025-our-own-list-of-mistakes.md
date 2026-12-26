# 0025 Our own list of what broke

December 2026. Accepted.

**What.** When a program of ours stops where it should not, that is kept in one table, `mistake`: where it was, what the program said, how often, and the word that finds the rest in the log. Four sides tell it: the API, the worker, the server that makes the pages (`apps/web/instrumentation.ts`), and the browser of a visitor (`watch-mistakes.tsx`). One of us reads it on page 10.30, and hears of each new line once.

**Why.** The page of a mistake has always said “we already know about it”. That was not true. A failure stood in the log, and nobody reads a log that nobody rings about. The first to know would have been the customer whose order did not go through.

**What else we looked at.**

- *Sentry, or another company for this.* It does more: it groups, it shows the line of code, it counts by release. But it is one more account, one more company that sees something of every visitor and has to stand in the privacy policy, and its script in the browser needs a hole in our rule that only our own scripts run ([0024](0024-one-word-and-closed-headers.md)). For one person who looks after everything, a list with place, words and count is enough to begin. If it is not, `makeNoteMistake` is the one place from which a copy could go out.
- *Reading the log.* Fly.io keeps it, and a program could search it for errors. Then an alarm would depend on a second company, and nothing would remember what was fixed.

**What follows.**

- Nothing in the table says whom it hit. An error can hold what somebody typed, so its words are cleaned before they are kept (`packages/core/src/shared/mistake.ts`): no email, address, key or long number, and an address of a page only as its pattern.
- What a browser tells us is never believed. It is cleaned once more, one address can tell ten a day, and three browsers have to say the same before we hear of it. So nobody alone can ring our phone.
- A company that does not answer is not a mistake. That goes into `trouble`, as before.
- The browser's words are short, because its code is packed: “x is not a function”. Which button it was, somebody has to find out by trying the page.
