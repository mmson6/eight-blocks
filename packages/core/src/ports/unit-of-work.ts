import type { Who } from "../shared/who";

/**
 * One use case is one transaction: the new state, the entry in the books and the message about it are
 * saved together, or nothing is. What can be read and written exists only inside `run`.
 *
 * Two changes can stand in each other's way. Then one of them begins again from the start, so `work` must not remember anything
 * outside of itself, and calls nobody else (that is what the outbox is for).
 */
export interface UnitOfWork<Tx> {
  run<T>(who: Who, work: (tx: Tx) => Promise<T>): Promise<T>;
  /** Only to look: it can change nothing and holds nobody up. Every page is read this way. */
  look<T>(who: Who, work: (tx: Tx) => Promise<T>): Promise<T>;
}
