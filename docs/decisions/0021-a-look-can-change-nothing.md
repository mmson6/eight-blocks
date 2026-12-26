# 0021 A look can change nothing

December 2026. Accepted, after a browser test had shown a deadlock.

**What.** A page or an email reads in a transaction that is `read only` and takes no locks (`unit.look`, `withLook`). A change runs in `unit.run`, which locks what it changes and begins again when two changes stood in each other's way.

**What happened.** The page of an order asked the same store as the button that changes it, and that store locks its rows. The page held the business and wanted the order; the email about that order held the order and wanted the business. PostgreSQL ended one of them, and somebody saw “Something did not work”.

**Why this way.**

- One set of queries for both. A second set for pages would drift away from the first.
- The database holds the promise, not our care: in a read-only transaction a forgotten change or lock is an error, and a test finds it.
- To begin again is safe here, because a use case keeps nothing outside of its transaction and calls nobody while it runs (rule 8 in `CLAUDE.md`).

**Later: one state of things.** A page asks ten questions, and between two of them somebody else is done. A test order was taken away while its page was read, and the page broke. So a look is also `repeatable read`: PostgreSQL answers all of it as things stood at the first question. That costs nothing, because a transaction that only reads never has to begin again for it.

**What else we looked at.**

- *A higher level of isolation for everything* (`serializable`). It ends more transactions, also ones that would have been fine, and each needs a second try.
- *Only the second try.* It would have hidden the waiting. A page of a shop on its roast day would still wait for whoever presses “All roasted”.

**What follows.** A new reader uses `withLook`. A use case that only reads uses `look`. Whoever changes something of a business holds the business first, so that two changes come one after the other.
