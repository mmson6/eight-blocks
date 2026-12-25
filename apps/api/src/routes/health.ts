import { HealthResponse, ReadyResponse } from "@hereabouts/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";

export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  const { checkDatabase } = app.diContainer.cradle;

  // "Is the process alive?" Never touches the database.
  app.get("/healthz", { schema: { tags: ["ops"], response: { 200: HealthResponse } } }, async () => ({
    status: "ok" as const,
  }));

  // "Can it serve requests?" The host stops sending traffic while this returns 503.
  app.get(
    "/readyz",
    { schema: { tags: ["ops"], response: { 200: ReadyResponse, 503: ReadyResponse } } },
    async (_request, reply) => {
      if (await checkDatabase()) {
        return { status: "ok" as const, database: "ok" as const };
      }
      return reply.code(503).send({ status: "unavailable", database: "down" });
    },
  );
};
