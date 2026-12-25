import type { Clock, Who } from "@hereabouts/core";
import type { Database } from "../database";
import { readCheckout } from "./checkout";

/** What pages read. Each function runs for one person and returns only what that person may see. */
export function makePages({ database: db, clock }: { readonly database: Database; readonly clock: Clock }) {
  return {
    checkout: (who: Who, id: string) => readCheckout(db, who, id, clock.now()),
  };
}
export type Pages = ReturnType<typeof makePages>;
