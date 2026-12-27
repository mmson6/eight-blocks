import type { App } from "@eightblocks/backend";
import { HealthResponse, ReadyResponse, WorkerResponse } from "@eightblocks/contracts";
import type { FastifyInstance } from "fastify";

/** The host and the monitor ask every few seconds, so these write no line of their own. */
const quiet = { logLevel: "warn" } as const;

export function opsRoutes(server: FastifyInstance, app: App) {
  // "Is the process alive?" Never touches the database.
  server.get(
    "/healthz",
    { ...quiet, schema: { tags: ["ops"], response: { 200: HealthResponse } } },
    async () => ({
      status: "ok" as const,
    }),
  );

  // "Can it serve requests?" The host stops sending traffic while this returns 503.
  server.get(
    "/readyz",
    { ...quiet, schema: { tags: ["ops"], response: { 200: ReadyResponse, 503: ReadyResponse } } },
    async (_request, reply) => {
      if (await app.checkDatabase()) return { status: "ok" as const, database: "ok" as const };
      return reply.code(503).send({ status: "unavailable", database: "down" });
    },
  );

  // "Does the worker run?" It watches everything else, so somebody outside has to watch it.
  server.get(
    "/workerz",
    { ...quiet, schema: { tags: ["ops"], response: { 200: WorkerResponse, 503: WorkerResponse } } },
    async (_request, reply) =>
      (await app.workerRuns()) ? { status: "ok" as const } : reply.code(503).send({ status: "silent" }),
  );
}
