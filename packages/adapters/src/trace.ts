import { AsyncLocalStorage } from "node:async_hooks";

/**
 * One word from the tap to the email (docs/PRINCIPLES.md, part 5). Every request has one, and every message of the worker goes on with
 * the word of the request that wrote it. It stands in each line of the log, on what a change puts in line (`outbox.trace`), and on
 * the email in the end (`message_sent.trace`). So one search shows where something stopped.
 */
export interface Trace {
  readonly id: string;
  /** How often the database was asked for it. */
  queries: number;
}
const running = new AsyncLocalStorage<Trace>();

export const newTrace = (id: string): Trace => ({ id, queries: 0 });
/** Everything that `work` does, and everything that it starts, belongs to this one. */
export const inTrace = <T>(trace: Trace, work: () => T): T => running.run(trace, work);
export const traceNow = (): Trace | null => running.getStore() ?? null;

export function countQuery(): void {
  const trace = running.getStore();
  if (trace) trace.queries += 1;
}
