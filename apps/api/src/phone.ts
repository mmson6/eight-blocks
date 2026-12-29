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
  const [, kind, version] =
    /^(iphone|android|roaster-ios|roaster-android) (\d{1,3}(?:\.\d{1,3}){0,2})$/.exec(String(said ?? "")) ??
    [];
  return kind && version ? { kind: kind as AppKind, version } : null;
}

export const isForRoasters = (phone: Phone): boolean => phone.kind.startsWith("roaster-");

/**
 * An app that is too old for our prices is asked to update before it orders. Everything else it still can. The app for roasteries hands over, roasts
 * and packs in every version, and asks for the new one before it changes anything else.
 */
export async function oldAppsUpdateFirst(
  app: App,
  spec: EndpointSpec,
  request: FastifyRequest,
): Promise<void> {
  const phone = phoneOf(request);
  if (!phone) return;
  const mayStay = isForRoasters(phone)
    ? spec.method === "GET" || spec.evenOld === true || (await app.ourSwitches.mayWork(phone.version))
    : !spec.orders || (await app.ourSwitches.mayOrder(phone.version));
  if (!mayStay) throw new Refused("update_needed");
}
