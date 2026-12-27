import type { Worker, WorkerLog } from "@eightblocks/backend";

export interface Rhythm {
  /** Between two looks at the queue. As long as something waits there is no break. */
  readonly messagesMs: number;
  /** Between two looks at the clock. */
  readonly jobsMs: number;
}
export const USUAL: Rhythm = { messagesMs: 2000, jobsMs: 10_000 };

/**
 * Sends what waits and runs what is due, until somebody says stop. Two rounds side by side, so a job that takes a minute
 * does not keep a receipt waiting. An error is written down and the round goes on.
 */
export function keepGoing(worker: Worker, log: WorkerLog, rhythm: Rhythm = USUAL) {
  let isOver = false;
  const sleeping = new Set<() => void>();
  const pause = (ms: number) =>
    new Promise<void>((done) => {
      const wake = () => {
        clearTimeout(timer);
        sleeping.delete(wake);
        done();
      };
      const timer = setTimeout(wake, ms);
      sleeping.add(wake);
    });

  async function round(name: string, ms: number, work: () => Promise<boolean>): Promise<void> {
    while (!isOver) {
      let more = false;
      try {
        more = await work();
      } catch (error) {
        log.error(name, error);
      }
      if (!more && !isOver) await pause(ms);
    }
  }
  const rounds = Promise.all([
    round("messages", rhythm.messagesMs, async () => (await worker.sendWhatWaits()) > 0),
    round("jobs", rhythm.jobsMs, async () => {
      await worker.runJobs();
      return false;
    }),
  ]);

  return {
    /** Finishes what is in its hands and takes nothing new. */
    async stop(): Promise<void> {
      isOver = true;
      for (const wake of [...sleeping]) wake();
      await rounds;
    },
  };
}
