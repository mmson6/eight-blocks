import type { Clock, Secrets, Who } from "@hereabouts/core";
import type { Database } from "../database";
import { readMe } from "./account";
import { readCheckout } from "./checkout";
import { makeOrderPages } from "./orders";
import { makeShelfPages } from "./shelf";
import { makeShopPages } from "./shop";
import { makeShopToolPages } from "./shop-tools";
import { makeWorkPages } from "./work";
import { makeWorkProblemPages } from "./work-problems";

export interface PageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly config: { readonly filesUrl: string };
}

/** What pages read. Each function runs for one person and returns only what that person may see. */
export function makePages({ database, clock, secrets, config }: PageDeps) {
  const fileUrl = (key: string) => `${config.filesUrl}/${key}`;
  return {
    checkout: (who: Who, id: string) => readCheckout(database, who, id, clock.now()),
    me: (who: Who & { readonly kind: "user" }, email: string) => readMe(database, who, email),
    shop: makeShopPages({ database, clock, fileUrl }),
    orders: makeOrderPages({ database, clock, secrets }),
    work: makeWorkPages({ database, clock, secrets }),
    problems: makeWorkProblemPages({ database, clock, secrets }),
    shelf: makeShelfPages({ database, clock, secrets }),
    shopTools: makeShopToolPages({ database, clock, secrets }),
  };
}
export type Pages = ReturnType<typeof makePages>;
