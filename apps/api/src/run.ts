import type { Config, Wired } from "@eightblocks/backend";
import { buildServer } from "./server";

/** Starts the server and closes it in order when the host says so. */
export async function run({ app, close }: Wired, config: Config) {
  const server = await buildServer({ app, close, logger: { level: config.logLevel } });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      server.log.info(`${signal} received, closing`);
      server.close().then(
        () => process.exit(0),
        (error) => {
          server.log.error(error);
          process.exit(1);
        },
      );
    });
  }
  try {
    await server.listen({ host: config.host, port: config.port });
  } catch (error) {
    server.log.error(error);
    process.exit(1);
  }
  return server;
}
