import type { Clock, Who } from "@hereabouts/core";
import type { Database } from "../database";
import { readMe } from "./account";
import { readCheckout } from "./checkout";
import { makeShopPages } from "./shop";

export interface PageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly config: { readonly filesUrl: string };
}

/** What pages read. Each function runs for one person and returns only what that person may see. */
export function makePages({ database, clock, config }: PageDeps) {
  const fileUrl = (key: string) => `${config.filesUrl}/${key}`;
  return {
    checkout: (who: Who, id: string) => readCheckout(database, who, id, clock.now()),
    me: (who: Who & { readonly kind: "user" }, email: string) => readMe(database, who, email),
    shop: makeShopPages({ database, clock, fileUrl }),
  };
}
export type Pages = ReturnType<typeof makePages>;
