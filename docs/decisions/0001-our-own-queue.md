# 0001 Our own queue and job table

December 2026. Accepted.

**What.** Everything that leaves the house (email, refund, label, payout, alarm) is a row in `outbox`, written in the transaction of the change it tells about. The worker takes rows that are due with `for update skip locked`, so several workers can run. Timed work stands in one list (`JOBS`), and the table `job` remembers when each is due and who has it.

**Why.** A job has to read the clock it is handed. Then a test moves the clock from Thursday to the first Monday of January and sees the letter of that day. pg-boss goes by the clock of the database, and its schedule lives in its own tables, so neither a test nor a person can see in one place what will happen when.

**We also looked at** pg-boss (the plan until December), graphile-worker (the same question about the clock) and a queue of a cloud service (a second place that can disagree with the database).

**What follows.** We own about 150 lines that a library would have. A message that fails is tried again after 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours, then one of us hears. A job may run twice: each asks “is this still so?” inside its transaction. Night jobs run at a fixed hour of UTC. Jobs for a local hour are asked often and remember in `idempotency_key` that a city had its day.
