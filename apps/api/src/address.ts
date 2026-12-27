import type { App } from "@eightblocks/backend";
import type { EndpointSpec } from "@eightblocks/contracts";
import { oneVisitor, Refused } from "@eightblocks/core";
import type { FastifyRequest } from "fastify";

/** The first of a list, "203.0.113.7, 70.41.3.18". */
const firstOf = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.split(",")[0]?.trim() ?? "";

/**
 * Whose computer it is on the network. The website passes on the calls of its visitors and says whose they are, and we
 * believe it because it knows our key. Of everybody else we take what the host saw, never what they say themselves. Of a new
 * address only the half that belongs to the whole home (`oneVisitor`).
 */
export function addressOf(config: App["config"], request: FastifyRequest): string {
  const isOurWebsite = config.webKey === null || request.headers["x-web-key"] === config.webKey;
  const said = isOurWebsite
    ? firstOf(request.headers["x-visitor-address"])
    : config.clientAddressHeader
      ? firstOf(request.headers[config.clientAddressHeader])
      : "";
  return oneVisitor(said || request.socket.remoteAddress || "unknown");
}

/** "Please wait a few minutes" (docs/JOBS_AND_MESSAGES.md, part 6). */
export async function watchTheLimits(app: App, spec: EndpointSpec, request: FastifyRequest): Promise<void> {
  if (!app.config.callLimits || spec.door === "machine" || spec.limit === "none") return;
  const from = addressOf(app.config, request);
  const isFine =
    app.limits.aMinute(from, spec.method !== "GET") &&
    (!spec.limit || (await app.limits.allows(spec.id, from, spec.limit)));
  if (!isFine) throw new Refused("too_often");
}
