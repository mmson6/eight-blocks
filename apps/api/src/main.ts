import { buildApp } from "./app";
import { loadConfig } from "./config";
import { buildContainer, productionAdapters } from "./container";

const config = loadConfig();
const adapters = productionAdapters(config);
const container = buildContainer(config, adapters);
const app = await buildApp({ container, adapters, logger: { level: config.logLevel } });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    app.log.info(`${signal} received, closing`);
    app.close().then(
      () => process.exit(0),
      (error) => {
        app.log.error(error);
        process.exit(1);
      },
    );
  });
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
