import { fastifyAwilixPlugin } from "@fastify/awilix";
import swagger from "@fastify/swagger";
import { codeForStatus, type ErrorCode, type ErrorResponse } from "@hereabouts/contracts";
import { PricingConfigError } from "@hereabouts/core";
import Fastify, {
  type FastifyBaseLogger,
  type FastifyError,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import type { Adapters, AppContainer } from "./container";
import { devPricingRoutes } from "./routes/dev-pricing";
import { healthRoutes } from "./routes/health";

export interface BuildAppOptions {
  readonly container: AppContainer;
  readonly adapters: Pick<Adapters, "close">;
  readonly logger?: { readonly level: string; readonly stream?: { write(line: string): void } };
}

/**
 * What a log line may hold. A log is kept for 30 days and read by people and tools, so it never holds
 * who somebody is or a key that opens something: no address with its values (links in our emails end in
 * a token), no IP address, no cookie, and no values a database puts into its errors.
 * The same goes for error reports to another company, once we send them (ARCHITECTURE.md, "Logs").
 */
const logSerializers = {
  req: (request: FastifyRequest) => ({
    method: request.method,
    route: request.routeOptions?.url ?? "no such route",
  }),
  err: (error: Error & { code?: unknown }) => ({
    type: error.name,
    message: error.message,
    stack: error.stack ?? "",
    code: error.code,
  }),
};

/** Builds the HTTP server without starting it, so tests can call it in-process. */
export async function buildApp({ container, adapters, logger }: BuildAppOptions) {
  const app = Fastify({
    logger: logger ? { ...logger, serializers: logSerializers } : false,
    // An address nobody can read never reaches the handlers below, so it gets our shape of answer here.
    // The address itself is not repeated: it may hold a key.
    frameworkErrors: (error, _request, reply) => {
      const status = error.statusCode ?? 400;
      (reply as FastifyReply).code(status).send(body(codeForStatus(status), "This address cannot be read"));
    },
  }).withTypeProvider<ZodTypeProvider>();
  const config = container.cradle.config;

  // Zod schemas from packages/contracts validate requests and shape responses.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(fastifyAwilixPlugin, {
    container,
    disposeOnClose: true,
    disposeOnResponse: false,
    strictBooleanEnforced: true,
  });

  await app.register(swagger, {
    openapi: {
      info: { title: "Hereabouts API", version: "0.0.0" },
    },
    transform: jsonSchemaTransform,
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const first = error.validation[0];
      const where = first?.instancePath ? `${first.instancePath.replace(/^\//, "")}: ` : "";
      return reply.code(400).send(body("invalid_request", `${where}${first?.message ?? error.message}`));
    }
    if (error instanceof PricingConfigError) {
      logError(request.log, error);
      return reply.code(500).send(body("pricing_config", "Fee plans are misconfigured"));
    }
    if (typeof error.statusCode === "number" && error.statusCode < 500) {
      return reply.code(error.statusCode).send(body(codeForStatus(error.statusCode), error.message));
    }
    logError(request.log, error);
    return reply.code(500).send(body("internal", "Something went wrong"));
  });

  app.setNotFoundHandler((_request, reply) => reply.code(404).send(body("not_found", "No such route")));

  await app.register(healthRoutes);
  if (config.exposeDevRoutes) {
    await app.register(devPricingRoutes, { prefix: "/v1/dev" });
  }

  app.get("/openapi.json", { schema: { hide: true } }, () => app.swagger());

  app.addHook("onClose", () => adapters.close());

  return app;
}

function body(code: ErrorCode, message: string): ErrorResponse {
  return { error: { code, message } };
}

function logError(log: FastifyBaseLogger, error: Error) {
  log.error({ err: error }, error.message);
}
