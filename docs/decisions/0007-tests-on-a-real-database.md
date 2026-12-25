# 0007 Use cases are tested over HTTP on a real database

December 2026. Accepted.

**What.** Rules are tested as functions. Everything else is tested through the server on a real PostgreSQL, with fakes only for other companies (`apps/stage`). The browser tests use the same stage: a city with shops, a clock that a test sets, a bank that says no when it is told to. Each test has a database of its own, copied from one that is filled once.

**Why.** Half of what can go wrong here is in the database: who may see a row, two people who buy the last bag, an entry that does not balance. A fake database would say yes to all of it. The stage costs two seconds for each test.

**We also looked at** fakes of the stores (fast, and they agree with the code instead of the database) and a shared test database (tests that disturb each other).

**What follows.** `given` says how something came to be, in the words of the shop. A test that sees an error in the log fails, also when its own expectation holds.
