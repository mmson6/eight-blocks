import type { Who } from "../shared/who";

/**
 * One use case is one transaction: the new state, the entry in the books and the message about it are
 * saved together, or nothing is. What can be read and written exists only inside `run`.
 */
export interface UnitOfWork<Tx> {
  run<T>(who: Who, work: (tx: Tx) => Promise<T>): Promise<T>;
}
