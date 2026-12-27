import type { WorkerLog } from "@eightblocks/backend";

/**
 * One line of JSON for each thing, like the API writes them. A log is kept for 30 days and read by people and tools, so
 * it never says who somebody is: no payload of a message, and of an error its name, its words and where it happened.
 */
export function makeLog(write: (line: string) => void = console.log) {
  const line = (level: "info" | "error", msg: string, more: object = {}) =>
    write(JSON.stringify({ level, time: new Date().toISOString(), app: "worker", msg, ...more }));
  return {
    info: (msg: string) => line("info", msg),
    error: (what: string, error: unknown, trace?: string) =>
      line("error", what, {
        ...(trace ? { trace } : {}),
        err:
          error instanceof Error
            ? { type: error.name, message: error.message, stack: error.stack ?? "" }
            : { type: "unknown", message: String(error) },
      }),
  } satisfies WorkerLog & { info(msg: string): void };
}
