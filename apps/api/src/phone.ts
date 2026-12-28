import type { App } from "@eightblocks/backend";
import { APP_HEADER, type AppKind, type EndpointSpec } from "@eightblocks/contracts";
import { Refused } from "@eightblocks/core";
import type { FastifyRequest } from "fastify";

/** What our apps say of themselves: `x-app: iphone 1.4.2`. */
export interface Phone {
  readonly kind: AppKind;
  readonly version: string;
}

/** null: it is a browser, or somebody who says nothing that we know. */
export function phoneOf(request: FastifyRequest): Phone | null {
  const said = request.headers[APP_HEADER];
  const [, kind, version] = /^(iphone|android) (\d{1,3}(?:\.\d{1,3}){0,2})$/.exec(String(said ?? "")) ?? [];
  return kind && version ? { kind: kind as AppKind, version } : null;
}

/** An app that is too old for our prices is asked to update before it orders. Everything else it still can. */
export async function oldAppsUpdateFirst(
  app: App,
  spec: EndpointSpec,
  request: FastifyRequest,
): Promise<void> {
  if (!spec.orders) return;
  const phone = phoneOf(request);
  if (phone && !(await app.ourSwitches.mayOrder(phone.version))) throw new Refused("update_needed");
}
