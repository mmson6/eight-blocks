import type { z } from "zod";
import type { ErrorCode } from "./errors";

/**
 * One call to the server, described once. From this one object come: the check of what arrives, the types on
 * both sides, the OpenAPI document, the client (`call`), and the test that sends a stranger to every door.
 */
export interface EndpointSpec {
  /** The name of the call, for the document, the tests and the log. */
  readonly id: string;
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** `/v1/shop/orders/:number` */
  readonly path: `/${string}`;
  readonly door: Door;
  /** One sentence for the document. */
  readonly what: string;
  readonly params?: z.ZodObject;
  readonly query?: z.ZodObject;
  readonly body?: z.ZodType;
  readonly answer: z.ZodType;
  /**
   * One of us may call it too, for a shop that we type in for its owner, until they press the button in our email (Web 10.23).
   * Never what is an owner's own: the signature, the bank, the numbers, their customers, and what their own store sells.
   */
  readonly weType?: true;
  /**
   * It orders or pays for something. An app that is older than the one we allow gets `update_needed` here (App 10.5): it may not know our
   * prices and terms as they are now. It can still open orders and show a code.
   */
  readonly orders?: true;
  /**
   * An app for roasteries that is too old may still do this: whatever happens in the shop anyway, and stopping a coffee (roasters 10.4). Reading
   * always works.
   */
  readonly evenOld?: true;
  /**
   * A tablet of the shop can do what staff can. This one it cannot do before somebody has said "It is me" on their own phone: it stops a roast,
   * moves one, or writes to a customer (roasters 12.8).
   */
  readonly person?: true;
  /** It creates something that must exist once: an order, a payment, a refund, a label. Needs an `Idempotency-Key`. */
  readonly once?: true;
  /**
   * So often from one address on the network. "none": it always works, like "Stop these emails". Without a word of its own a
   * call has only the limits that hold for everything (docs/JOBS_AND_MESSAGES.md, part 6).
   */
  readonly limit?: { readonly most: number; readonly per: "hour" | "day" } | "none";
}

/**
 * Who may come in. A door is closed until somebody opens it: an endpoint without one does not compile.
 *
 * - everybody: no sign-in. If somebody is signed in, we know who.
 * - signed_in: a person with an account.
 * - customer:  signed in, or a guest in the browser that paid, or with the link from the receipt.
 * - staff, manager, owner: at work in the roastery whose id stands in the address.
 * - member:    anybody of that roastery, also its accountant.
 * - numbers:   whoever may read that roastery's books: owner, manager, accountant.
 * - us, us_everything: our own people; the second kind may also move money and change rules.
 * - machine:   another computer, which proves itself with a signature.
 */
export type Door =
  | "everybody"
  | "signed_in"
  | "customer"
  | "staff"
  | "manager"
  | "owner"
  | "member"
  | "numbers"
  | "us"
  | "us_everything"
  | "machine";

/** Our apps say who they are with every call: `x-app: iphone 1.4.2`, or `roaster-ios 1.0.0` from the one for roasteries. The website says nothing. */
export const APP_HEADER = "x-app";
export type AppKind = "iphone" | "android" | "roaster-ios" | "roaster-android";

export const endpoint = <const E extends EndpointSpec>(spec: E): E => spec;

type Part<E, K extends string> = E extends { readonly [P in K]: infer S extends z.ZodType }
  ? { readonly [P in K]: z.input<S> }
  : unknown;

/** What the caller sends. */
export type InputOf<E extends EndpointSpec> = Part<E, "params"> & Part<E, "query"> & Part<E, "body">;
/** What comes back. */
export type AnswerOf<E extends EndpointSpec> = z.output<E["answer"]>;

export interface How {
  /** Where the server is. Empty in the browser: the website passes `/v1` on. */
  readonly baseUrl: string;
  readonly headers?: Readonly<Record<string, string>>;
  /** Passed to `fetch` as it is, for example Next's `next: { tags }`. */
  readonly init?: Omit<RequestInit, "body" | "headers" | "method">;
  /** For a call that must happen once. The same key again gives the same answer. */
  readonly key?: string;
  /** The app keeps its cookies itself, so it does the last step. */
  readonly fetch?: typeof fetch;
}

/** The server said no, or did not answer. A page goes by `code` and shows its own words. */
export class ApiError extends Error {
  override readonly name = "ApiError";
  constructor(
    readonly code: ErrorCode | (string & {}),
    readonly status: number,
    /** What the code brings along, for example `allowedActions`, a new total, the next roast. */
    readonly details: Readonly<Record<string, unknown>> = {},
    message: string = code,
  ) {
    super(message);
  }
}

export function pathOf(spec: EndpointSpec, input: { params?: unknown; query?: unknown }): string {
  const params = (input.params ?? {}) as Record<string, unknown>;
  const path = spec.path.replace(/:(\w+)/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined || value === null || value === "") throw new Error(`${spec.id} needs "${name}"`);
    return encodeURIComponent(String(value));
  });
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries((input.query ?? {}) as Record<string, unknown>)) {
    if (value !== undefined && value !== null && value !== "") query.set(name, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export async function call<const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  how: How,
): Promise<AnswerOf<E>> {
  const { body } = input as { body?: unknown };
  let response: Response;
  let text: string;
  try {
    response = await (how.fetch ?? fetch)(`${how.baseUrl}${pathOf(spec, input as object)}`, {
      ...how.init,
      method: spec.method,
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(how.key ? { "idempotency-key": how.key } : {}),
        ...how.headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    text = await response.text();
  } catch {
    // Nobody there, too slow, or cut off in the middle of the answer.
    throw new ApiError("no_answer", 0);
  }
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // An error page of something between us and the server.
  }
  if (!response.ok) {
    const error = (
      json as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null
    )?.error;
    throw new ApiError(error?.code ?? "no_answer", response.status, error?.details, error?.message);
  }
  return json as AnswerOf<E>;
}
