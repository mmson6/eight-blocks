// Background worker. PLACEHOLDER for M0: it starts, stays up, and shuts down cleanly so the
// deploy pipeline has something to run. It does no work yet.
//
// M1 adds: pg-boss, the outbox relay (outbox table → queue), and the first consumers
// (receipt email, roastery new-order alert). See docs/ARCHITECTURE.md, "Notifications".

const startedAt = new Date().toISOString();
console.log(`[worker] started ${startedAt}. No jobs are registered yet.`);

const keepAlive = setInterval(() => {}, 60_000);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    console.log(`[worker] ${signal} received, stopping`);
    clearInterval(keepAlive);
  });
}
