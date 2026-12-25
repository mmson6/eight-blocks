import type { App } from "@hereabouts/backend";
import { HealthResponse, ReadyResponse, WorkerResponse } from "@hereabouts/contracts";
import type { FastifyInstance } from "fastify";

export function opsRoutes(server: FastifyInstance, app: App) {
  // "Is the process alive?" Never touches the database.
  server.get("/healthz", { schema: { tags: ["ops"], response: { 200: HealthResponse } } }, async () => ({
    status: "ok" as const,
  }));

  // "Can it serve requests?" The host stops sending traffic while this returns 503.
  server.get(
    "/readyz",
    { schema: { tags: ["ops"], response: { 200: ReadyResponse, 503: ReadyResponse } } },
    async (_request, reply) => {
      if (await app.checkDatabase()) return { status: "ok" as const, database: "ok" as const };
      return reply.code(503).send({ status: "unavailable", database: "down" });
    },
  );

  // "Does the worker run?" It watches everything else, so somebody outside has to watch it.
  server.get(
    "/workerz",
    { schema: { tags: ["ops"], response: { 200: WorkerResponse, 503: WorkerResponse } } },
    async (_request, reply) =>
      (await app.workerRuns()) ? { status: "ok" as const } : reply.code(503).send({ status: "silent" }),
  );
}
