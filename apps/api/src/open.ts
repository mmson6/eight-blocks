import { createHash } from "node:crypto";
import { isNotTheirs } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import { type AnswerOf, type EndpointSpec, ErrorResponse } from "@eightblocks/contracts";
import { Refused } from "@eightblocks/core";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { addressOf, watchTheLimits } from "./address";
import { type Entered, enter } from "./door";
import { oldAppsUpdateFirst } from "./phone";

type Parsed<E, K extends string> = E extends { readonly [P in K]: infer S extends z.ZodType }
  ? z.output<S>
  : undefined;

export interface Call<E extends EndpointSpec> extends Entered {
  readonly params: Parsed<E, "params">;
  readonly query: Parsed<E, "query">;
  readonly body: Parsed<E, "body">;
  readonly request: FastifyRequest;
  readonly reply: FastifyReply;
}

/** What a handler may hand back: the same shape, also if it promises not to change it. */
type Told<T> = T extends readonly (infer U)[]
  ? readonly Told<U>[]
  : T extends object
    ? { readonly [K in keyof T]: Told<T[K]> }
    : T;

/** Every endpoint that is open. The tests send a stranger to each of them. */
export type Opened = EndpointSpec[];

/**
 * Opens one endpoint. What comes in is checked with its schema, the door is watched, what goes out holds only what
 * the schema names. A call that creates something is done once for each `Idempotency-Key`.
 */
export function opener(server: FastifyInstance, app: App, opened: Opened) {
  return function open<const E extends EndpointSpec>(
    spec: E,
    handle: (call: Call<E>) => Promise<Told<AnswerOf<E>>>,
  ) {
    opened.push(spec);
    server.route({
      method: spec.method,
      url: spec.path,
      schema: {
        operationId: spec.id,
        summary: spec.what,
        tags: [spec.path.split("/")[2] ?? "ops"],
        ...(spec.params ? { params: spec.params } : {}),
        ...(spec.query ? { querystring: spec.query } : {}),
        ...(spec.body ? { body: spec.body } : {}),
        response: { 200: spec.answer, "4xx": ErrorResponse, "5xx": ErrorResponse },
      },
      handler: async (request, reply) => {
        await watchTheLimits(app, spec, request);
        await oldAppsUpdateFirst(app, spec, request);
        const entered = await enter(app, spec, request);
        if (entered.shop && entered.me && !entered.us) app.limits.sawShop(addressOf(app.config, request));
        const call = {
          ...entered,
          params: request.params,
          query: request.query,
          body: request.body,
          request,
          reply,
        } as unknown as Call<E>;
        /**
         * The door let them in, and a moment later the database says that a row is not theirs: somebody was taken off the team while they
         * pressed. So the door is asked once more, and its answer is what they read. If it still lets them in, a policy is wrong, and that
         * is a mistake of ours.
         */
        const work = async () => {
          try {
            return await handle(call);
          } catch (error) {
            if (isNotTheirs(error)) await enter(app, spec, request);
            throw error;
          }
        };
        // Whoever sends a key can send the same thing again when no answer came. Where it would cost somebody money, we ask for one.
        const key = request.headers["idempotency-key"];
        if (!spec.once && key === undefined) return work();

        if (typeof key !== "string" || key.length < 8 || key.length > 200) {
          throw new Refused("invalid_request", { field: "idempotency-key" });
        }
        const actor = entered.me?.userId ?? request.cookies.eb_browser ?? "guest";
        const hash = createHash("sha256")
          .update(JSON.stringify([spec.id, request.params ?? null, request.body ?? null]))
          .digest("hex");
        const begun = await app.onceStore.begin(key, actor, hash, app.clock.now());
        if (begun.state === "done") return begun.answer as AnswerOf<E>;
        if (begun.state === "busy") throw new Refused("changed_meanwhile", { why: "still_working" });
        if (begun.state === "other") throw new Refused("invalid_request", { field: "idempotency-key" });
        try {
          const answer = await work();
          await app.onceStore.finish(key, answer);
          return answer;
        } catch (error) {
          await app.onceStore.forget(key);
          throw error;
        }
      },
    });
  };
}
export type Open = ReturnType<typeof opener>;
