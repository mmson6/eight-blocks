import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { APPLE, inTrace, isDatabaseAway, newTrace, type Trace } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import { codeForStatus, ERROR_STATUS, type ErrorCode, type ErrorResponse } from "@eightblocks/contracts";
import {
  HelperSilent,
  LARGEST_FILE,
  LARGEST_SHEET,
  PricingConfigError,
  Refused,
  type RefusedCode,
} from "@eightblocks/core";
import cookie from "@fastify/cookie";
import swagger from "@fastify/swagger";
import Fastify, {
  type FastifyBaseLogger,
  type FastifyError,
  type FastifyReply,
  type FastifyRequest,
  LogController,
} from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { addressOf } from "./address";
import { headersOf } from "./door";
import { type Opened, opener } from "./open";
import { phoneOf } from "./phone";
import { accountRoutes } from "./routes/account";
import { appRoutes } from "./routes/app";
import { buyingRoutes } from "./routes/buying";
import { connectionRoutes } from "./routes/connections";
import { customerRoutes } from "./routes/customers";
import { findingRoutes } from "./routes/finding";
import { floorRoutes } from "./routes/floor";
import { friendRoutes } from "./routes/friends";
import { handRoutes } from "./routes/hands";
import { hereRoutes } from "./routes/here";
import { joiningRoutes } from "./routes/joining";
import { liveRoutes } from "./routes/live";
import { machineRoutes } from "./routes/machines";
import { mistakeRoutes } from "./routes/mistakes";
import { moneyRoutes } from "./routes/money";
import { numbersRoutes } from "./routes/numbers";
import { opsRoutes } from "./routes/ops";
import { orderRoutes } from "./routes/orders";
import { oursCityRoutes } from "./routes/ours-cities";
import { oursDayRoutes } from "./routes/ours-day";
import { oursHouseRoutes } from "./routes/ours-house";
import { oursListingRoutes } from "./routes/ours-listings";
import { oursMoneyRoutes } from "./routes/ours-money";
import { oursProblemRoutes } from "./routes/ours-problems";
import { oursRuleRoutes } from "./routes/ours-rules";
import { oursShopRoutes } from "./routes/ours-shops";
import { placeRoutes } from "./routes/place";
import { preparedRoutes } from "./routes/prepared";
import { regularRoutes } from "./routes/regular";
import { shelfRoutes } from "./routes/shelf";
import { teamRoutes } from "./routes/team";
import { walletRoutes } from "./routes/wallet";
import { wholesaleRoutes } from "./routes/wholesale";
import { wholesaleShopRoutes } from "./routes/wholesale-shop";
import { workRoutes } from "./routes/work";
import { workOrderRoutes } from "./routes/work-orders";
import { workProblemRoutes } from "./routes/work-problems";

declare module "fastify" {
  interface FastifyInstance {
    /** Every endpoint that is open, for the tests and the list of all calls. */
    opened: Opened;
  }
}

export interface BuildServerOptions {
  readonly app: App;
  readonly close: () => Promise<void>;
  readonly logger?: { readonly level: string; readonly stream?: { write(line: string): void } };
}

// A code of core without an HTTP status does not compile.
const statusOf = (code: RefusedCode): number => (ERROR_STATUS satisfies Record<RefusedCode, number>)[code];

/**
 * What a log line may hold. A log is kept for 30 days and read by people and tools, so it never holds
 * who somebody is or a key that opens something: no address with its values (links in our emails end in
 * a token), no IP address, no cookie, and no values a database puts into its errors.
 * The same goes for error reports to another company, once we send them (ARCHITECTURE.md, "Logs").
 */
const logSerializers = {
  req: (request: FastifyRequest) => ({ method: request.method, route: routeOf(request) }),
  err: (error: Error & { code?: unknown }) => ({
    type: error.name,
    message: error.message,
    stack: error.stack ?? "",
    code: error.code,
  }),
};

const routeOf = (request: FastifyRequest): string => request.routeOptions?.url ?? "no such route";

/** The website names each request, so all calls for one page have one word. Whoever calls without one gets a new one. */
const wordOf = (request: IncomingMessage): string => {
  const said = request.headers["x-request-id"];
  return typeof said === "string" && /^[\w-]{8,64}$/.test(said) ? said : randomUUID();
};

/** Builds the HTTP server without starting it, so tests can call it in-process. */
export async function buildServer({ app, close, logger }: BuildServerOptions) {
  const server = Fastify({
    logger: logger ? { ...logger, serializers: logSerializers } : false,
    // One line for each call, when it is over. It is written below.
    logController: new LogController({ disableRequestLogging: true, requestIdLogLabel: "trace" }),
    genReqId: wordOf,
    trustProxy: true,
    // The signed links under our emails are longer than the 100 letters that are usual.
    routerOptions: { maxParamLength: 500 },
    // An address nobody can read never reaches the handlers below, so it gets our shape of answer here.
    // The address itself is not repeated: it may hold a key.
    frameworkErrors: (error, _request, reply) => {
      const status = error.statusCode ?? 400;
      (reply as FastifyReply).code(status).send(body(codeForStatus(status), "This address cannot be read"));
    },
  });

  // Zod schemas from packages/contracts validate requests and shape responses.
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);

  // "Unsubscribe" in a mail program sends a form (RFC 8058). What is in it does not matter to us.
  server.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_r, _t, done) =>
    done(null, {}),
  );

  // A picture or a paper is the body itself. It is read as it is, and never larger than we take.
  server.addContentTypeParser(
    /^(image\/|application\/octet-stream|application\/pdf)/,
    { parseAs: "buffer", bodyLimit: LARGEST_FILE },
    (_request, bytes, done) => done(null, bytes),
  );

  // The same for a file of a shop system. The website sends every CSV and Excel file under this one name.
  server.addContentTypeParser(
    "application/x-sheet",
    { parseAs: "buffer", bodyLimit: LARGEST_SHEET },
    (_request, bytes, done) => done(null, bytes),
  );

  await server.register(cookie, { secret: app.config.authSecret });
  await server.register(swagger, {
    openapi: { info: { title: "Eight Blocks API", version: "1.0.0" } },
    transform: jsonSchemaTransform,
  });

  const traces = new WeakMap<FastifyRequest, Trace>();
  server.addHook("onRequest", (request, _reply, done) => {
    const trace = newTrace(request.id);
    traces.set(request, trace);
    inTrace(trace, done);
  });
  server.addHook("onResponse", async (request, reply) => {
    request.log.info(
      {
        method: request.method,
        route: routeOf(request),
        statusCode: reply.statusCode,
        ms: Math.round(reply.elapsedTime),
        queries: traces.get(request)?.queries,
      },
      "answered",
    );
  });

  // An answer is for whoever asked. Nothing in between keeps it, and a browser never takes it for a page.
  server.addHook("onSend", async (request, reply) => {
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    reply.header("x-content-type-options", "nosniff");
    reply.header("x-request-id", request.id);
  });

  // A page of somebody else cannot press our buttons: a browser says where a request comes from. Only Apple sends people back
  // with a form, and the library then looks whether we have sent them there.
  server.addHook("onRequest", async (request) => {
    const { origin } = request.headers;
    if (request.method === "GET" || request.method === "HEAD" || !origin) return;
    if (origin === APPLE && request.url.split("?")[0] === "/v1/auth/callback/apple") return;
    if (origin !== app.config.webUrl && origin !== `${request.protocol}://${request.host}`) {
      throw new Refused("not_yours", { why: "origin" });
    }
  });

  /** "We already know about it", says the page (Web 10.30). The answer does not wait for this. */
  const noteMistake = (request: FastifyRequest, error: Error, route = routeOf(request)) =>
    void app.noteMistake({ side: "api", place: `${request.method} ${route}`, trace: request.id }, error);
  server.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const fields = error.validation.map((v) => v.instancePath.replace(/^\//, "").replaceAll("/", "."));
      const first = error.validation[0];
      const where = fields[0] ? `${fields[0]}: ` : "";
      return reply
        .code(400)
        .send(body("invalid_request", `${where}${first?.message ?? error.message}`, { fields }));
    }
    if (error instanceof Refused) {
      return reply.code(statusOf(error.code)).send(body(error.code, error.message, error.details));
    }
    if (error instanceof HelperSilent) {
      logError(request.log, error);
      void app.noteSilence(error);
      return reply.code(503).send(body("helper_silent", error.message, { helper: error.helper }));
    }
    // The website shows "not working right now" (Web 11.6), and the monitor outside rings about `/readyz`.
    if (isDatabaseAway(error)) {
      logError(request.log, error);
      return reply.code(503).send(body("closed_for_a_moment", "The database does not answer"));
    }
    if (error instanceof PricingConfigError) {
      logError(request.log, error);
      noteMistake(request, error);
      return reply.code(500).send(body("pricing_config", "Fee plans are misconfigured"));
    }
    if (typeof error.statusCode === "number" && error.statusCode < 500) {
      return reply.code(error.statusCode).send(body(codeForStatus(error.statusCode), error.message));
    }
    logError(request.log, error);
    noteMistake(request, error);
    return reply.code(500).send(body("internal", "Something went wrong"));
  });
  server.setNotFoundHandler((_request, reply) => reply.code(404).send(body("not_found", "No such route")));

  // Signing in belongs to its library. It gets the request as it came.
  await server.register(async (auth) => {
    auth.removeAllContentTypeParsers();
    auth.addContentTypeParser("*", { parseAs: "string" }, (_request, text, done) => done(null, text));
    auth.route({
      method: ["GET", "POST"],
      url: "/v1/auth/*",
      schema: { hide: true },
      handler: async (request, reply) => {
        // The library counts by this address, too.
        const headers = headersOf(request);
        headers.set("x-forwarded-for", addressOf(app.config, request));
        // The library wants to know which page asks. A browser says it, and our app has no page. Nobody can borrow its name: before a page of
        // somebody else may send `x-app`, a browser asks us, and we do not answer that.
        if (!request.headers.origin && phoneOf(request)) headers.set("origin", app.config.webUrl);
        const answer = await app.signIn.handle(
          new Request(new URL(request.url, app.config.webUrl), {
            method: request.method,
            headers,
            ...(request.method === "POST" ? { body: (request.body as string | undefined) ?? "" } : {}),
          }),
        );
        reply.code(answer.status);
        // The library catches what goes wrong in it. Its addresses are plain words.
        if (answer.status >= 500)
          noteMistake(request, new Error(`The sign-in answered ${answer.status}`), request.url.split("?")[0]);
        answer.headers.forEach((value, name) => {
          if (name !== "set-cookie") reply.header(name, value);
        });
        for (const one of answer.headers.getSetCookie()) reply.header("set-cookie", one);
        return reply.send(answer.body ? Buffer.from(await answer.arrayBuffer()) : null);
      },
    });
  });

  const opened: Opened = [];
  const open = opener(server, app, opened);
  opsRoutes(server, app);
  await server.register(async (raw) => {
    // The signature of a message covers it as it came, letter by letter.
    raw.removeAllContentTypeParsers();
    raw.addContentTypeParser("*", { parseAs: "string" }, (_request, text, done) => done(null, text));
    machineRoutes(opener(raw, app, opened), app);
  });
  findingRoutes(open, app);
  accountRoutes(open, app);
  appRoutes(open, app);
  buyingRoutes(open, app);
  friendRoutes(open, app);
  regularRoutes(open, app);
  wholesaleRoutes(open, app);
  wholesaleShopRoutes(open, app);
  orderRoutes(open, app);
  hereRoutes(open, app);
  handRoutes(open, app);
  liveRoutes(open, app);
  walletRoutes(open, server, app);
  workRoutes(open, app);
  workOrderRoutes(open, app);
  workProblemRoutes(open, app);
  floorRoutes(open, app);
  shelfRoutes(open, app);
  placeRoutes(open, app);
  customerRoutes(open, app);
  teamRoutes(open, app);
  moneyRoutes(open, app);
  joiningRoutes(open, app);
  numbersRoutes(open, app);
  connectionRoutes(open, app);
  oursDayRoutes(open, app);
  oursProblemRoutes(open, app);
  oursListingRoutes(open, app);
  oursShopRoutes(open, app);
  oursRuleRoutes(open, app);
  oursHouseRoutes(open, app);
  mistakeRoutes(open, app);
  oursMoneyRoutes(open, app);
  oursCityRoutes(open, app);
  preparedRoutes(open, app);

  server.get("/openapi.json", { schema: { hide: true } }, () => server.swagger());
  server.addHook("onClose", close);

  server.decorate("opened", opened);
  return server;
}
export type Server = Awaited<ReturnType<typeof buildServer>>;

function body(code: ErrorCode, message: string, details?: Readonly<Record<string, unknown>>): ErrorResponse {
  return { error: { code, message, ...(details && Object.keys(details).length > 0 ? { details } : {}) } };
}

function logError(log: FastifyBaseLogger, error: Error) {
  log.error({ err: error }, error.message);
}
