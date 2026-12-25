import { createDatabase, makePostgresFeePlanReader, makeSecrets } from "@hereabouts/adapters";
import { FakeClock, FakeLabels, FakeMailbox, FakePayments } from "@hereabouts/testing";
import { loadConfig } from "../config";
import type { Outside } from "../container";
import { DESIGN_DAY } from "./samples";

export * from "./samples";
export * from "./world";

export interface FakeOutside extends Outside {
  readonly clock: FakeClock;
  readonly payments: FakePayments;
  readonly labels: FakeLabels;
  readonly mailbox: FakeMailbox;
}

/** Everything outside is a working fake, except the database. It is always a real one. */
export function fakeOutside(o: {
  readonly databaseUrl: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly signInPlugins?: Outside["signInPlugins"];
}): FakeOutside {
  const database = createDatabase(o.databaseUrl);
  const config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent", ...o.env, DATABASE_URL: o.databaseUrl });
  return {
    config,
    clock: new FakeClock(DESIGN_DAY),
    secrets: makeSecrets(config.authSecret),
    database,
    feePlans: makePostgresFeePlanReader(database),
    payments: new FakePayments(),
    labels: new FakeLabels(),
    mailbox: new FakeMailbox(),
    signInPlugins: o.signInPlugins,
  };
}
