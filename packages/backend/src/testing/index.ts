import { createDatabase, makePictures, makePostgresFeePlanReader, makeSecrets } from "@hereabouts/adapters";
import { FakeAlarm, FakeClock, FakeFiles, FakeLabels, FakeMailbox, FakePayments } from "@hereabouts/testing";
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
  readonly files: FakeFiles;
  readonly alarm: FakeAlarm;
}

/** Everything outside is a working fake, except the database. It is always a real one. */
export function fakeOutside(o: {
  readonly databaseUrl: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly signInPlugins?: Outside["signInPlugins"];
}): FakeOutside {
  const database = createDatabase(o.databaseUrl);
  const config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent", ...o.env, DATABASE_URL: o.databaseUrl });
  const clock = new FakeClock(DESIGN_DAY);
  const payments = new FakePayments();
  payments.clock = clock;
  return {
    config,
    clock,
    secrets: makeSecrets(config.authSecret),
    database,
    feePlans: makePostgresFeePlanReader(database),
    payments,
    labels: new FakeLabels(),
    mailbox: new FakeMailbox(),
    files: new FakeFiles(config.filesUrl),
    pictures: makePictures(),
    alarm: new FakeAlarm(),
    signInPlugins: o.signInPlugins,
  };
}
