import { z } from "zod";

// Something that every schema takes, made from the schema itself. So a test can knock at each door of the API, also at one that
// was built yesterday, and hear about the door and not about a missing field.

interface Schema {
  readonly type?: string | readonly string[];
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly anyOf?: readonly Schema[];
  readonly oneOf?: readonly Schema[];
  readonly allOf?: readonly Schema[];
  readonly properties?: Readonly<Record<string, Schema>>;
  readonly required?: readonly string[];
  readonly items?: Schema;
  readonly minItems?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly minimum?: number;
  readonly exclusiveMinimum?: number;
  readonly maximum?: number;
  readonly format?: string;
  readonly pattern?: string;
  readonly $ref?: string;
  readonly $defs?: Readonly<Record<string, Schema>>;
}

/** Texts that fit the patterns we use: a day, a month, an hour, digits, a phone, a word. */
const TEXTS = [
  "2027-04-20",
  "2027-04",
  "10:00",
  "2027-04-20T15:00:00.000Z",
  "1",
  "ABC234",
  "123456",
  "60647",
  "+13125550123",
  "IL",
  "word",
  "/word",
  "a-longer-word-1",
  "somebody@example.com",
  "https://example.com/a",
  "0c9f7f0e-3f2a-4c56-9d0c-0d5f0f3b7a11",
];
const BY_FORMAT: Readonly<Record<string, string>> = {
  email: "somebody@example.com",
  uri: "https://example.com/a",
  url: "https://example.com/a",
  uuid: "0c9f7f0e-3f2a-4c56-9d0c-0d5f0f3b7a11",
  date: "2027-04-20",
  "date-time": "2027-04-20T15:00:00.000Z",
};

function make(s: Schema, defs: Readonly<Record<string, Schema>>, name = ""): unknown {
  if (s.$ref) return make(defs[s.$ref.split("/").at(-1) ?? ""] ?? {}, defs);
  if (s.const !== undefined) return s.const;
  if (s.enum) return s.enum[0];
  const one = s.anyOf?.[0] ?? s.oneOf?.[0];
  if (one) return make(one, defs, name);
  if (s.allOf) return Object.assign({}, ...s.allOf.map((x) => make(x, defs)));
  const type = Array.isArray(s.type) ? s.type[0] : s.type;
  switch (type) {
    case "object":
      return Object.fromEntries((s.required ?? []).map((k) => [k, make(s.properties?.[k] ?? {}, defs, k)]));
    case "array":
      return Array.from({ length: s.minItems ?? 0 }, () => make(s.items ?? {}, defs));
    case "boolean":
      return true;
    case "integer":
    case "number":
      return Math.max(s.minimum ?? 1, (s.exclusiveMinimum ?? 0) + 1, Math.min(1, s.maximum ?? 1));
    case "null":
      return null;
    default: {
      // An address that we trim first is a plain text to the document.
      const known = BY_FORMAT[s.format ?? (/email|^to$/i.test(name) && !s.pattern ? "email" : "")];
      if (known) return known;
      const pattern = s.pattern ? new RegExp(s.pattern, "u") : null;
      const { minLength = 1, maxLength = Number.POSITIVE_INFINITY } = s;
      const fits = TEXTS.find(
        (t) => (!pattern || pattern.test(t)) && t.length >= minLength && t.length <= maxLength,
      );
      return fits ?? "x".repeat(minLength);
    }
  }
}

export function anyInput(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Schema;
  return make(json, json.$defs ?? {}) as Record<string, unknown>;
}
