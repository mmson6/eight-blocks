# 0024 One word from the tap to the email, and pages that run only our scripts

December 2026. Accepted.

**What.** Each request gets a word. The website makes it, the API writes it into its log line, the database keeps it with every message that waits (`outbox.trace`) and every email that went out (`message_sent.trace`), and the worker works in its name. And each page names a second word that only its own scripts carry, so a script that somebody smuggles into a page does not run.

**Why.** “I got no email” is a question about four programs. With one word it is one search. And a shop's page shows what people typed: names, notes, stories. We escape all of it, and the header is the second lock for the day when one place is forgotten.

**What else we looked at.**

- *OpenTelemetry.* It draws each step of each call, needs a place to send that to, and a library in every program. The word is already in the form it would use, so it can come later.
- *A list of allowed addresses for scripts instead of a word.* Google [showed](https://research.google/pubs/csp-is-dead-long-live-csp-on-the-insecurity-of-whitelists-and-the-future-of-content-security-policy/) that such lists can nearly always be walked around.

**What follows.**

- `AsyncLocalStorage` carries the word through the code (`packages/adapters/src/trace.ts`). No function takes it as an argument.
- The API writes one line for each call, with how long it took and how often it asked the database. `watch.test.ts` fails if a list asks more often when it is longer.
- A new service in the browser needs a line in `apps/web/src/content-policy.ts`. The browser tests fail without it.
- `Cross-Origin-Opener-Policy` stays off: Stripe's own forms open a window that has to answer.
- Pages cannot be kept by a server in between, because the word is another one each time. Today none is.
