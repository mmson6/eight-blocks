import { createDatabase, makePostgresFeePlanReader, pingDatabase, systemClock } from "@hereabouts/adapters";
import { type Clock, type FeePlanReader, makeQuoteCommission, type QuoteCommission } from "@hereabouts/core";
import { type AwilixContainer, asFunction, asValue, createContainer, InjectionMode } from "awilix";
import type { Config } from "./config";

/**
 * The composition root: the one place that decides which implementation sits behind each port.
 * Everything else receives its dependencies and never constructs them.
 */

/** Things that touch the outside world. Tests pass fakes; production passes the real ones. */
export interface Adapters {
  readonly clock: Clock;
  readonly feePlans: FeePlanReader;
  readonly checkDatabase: () => Promise<boolean>;
  /** Releases connections. Called when the server closes. */
  readonly close: () => Promise<void>;
}

/** Everything that can be resolved from the container, by name. */
export interface AppCradle {
  config: Config;
  clock: Clock;
  feePlans: FeePlanReader;
  checkDatabase: () => Promise<boolean>;
  quoteCommission: QuoteCommission;
}

export type AppContainer = AwilixContainer<AppCradle>;

export function productionAdapters(config: Config): Adapters {
  // The pool connects on first use, so creating it here does not open a connection yet.
  const db = createDatabase(config.databaseUrl);
  return {
    clock: systemClock,
    feePlans: makePostgresFeePlanReader(db),
    checkDatabase: () => pingDatabase(db),
    close: () => db.destroy(),
  };
}

export function buildContainer(config: Config, adapters: Adapters): AppContainer {
  // PROXY mode: factories take one object and destructure what they need.
  // strict: a missing registration or a lifetime mismatch throws, but only when it is first used.
  // docs/PRINCIPLES.md, part 2, says how that becomes a check at start-up.
  const container = createContainer<AppCradle>({
    injectionMode: InjectionMode.PROXY,
    strict: true,
  });

  container.register({
    config: asValue(config),

    // Ports
    clock: asValue(adapters.clock),
    feePlans: asValue(adapters.feePlans),
    checkDatabase: asValue(adapters.checkDatabase),

    // Use cases
    quoteCommission: asFunction(({ feePlans, clock }: AppCradle) =>
      makeQuoteCommission({ feePlans, clock }),
    ).singleton(),
  });

  return container;
}

declare module "@fastify/awilix" {
  interface Cradle extends AppCradle {}
}
