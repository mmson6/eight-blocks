import { loadConfig, makeWorker, wire } from "@eightblocks/backend";
import { productionOutside } from "@eightblocks/backend/production";
import { keepGoing } from "./keep-going";
import { makeLog } from "./log";

// Everything that happens without anybody waiting for it: emails, refunds, labels, payouts, and the jobs of
// docs/JOBS_AND_MESSAGES.md. Two of these can run at the same time, and nothing is done twice.
const log = makeLog();
const config = loadConfig();
const { app, close } = wire(productionOutside(config, "job"));
const going = keepGoing(makeWorker(app, log), log);
log.info("started");

let isStopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    if (isStopping) return;
    isStopping = true;
    log.info(`${signal} received, finishing`);
    going
      .stop()
      .then(close)
      .then(
        () => process.exit(0),
        (error) => {
          log.error("closing", error);
          process.exit(1);
        },
      );
  });
}
