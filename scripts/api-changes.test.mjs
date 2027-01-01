import assert from "node:assert/strict";
import { test } from "node:test";
import { apiChanges } from "./api-changes.mjs";

const text = { type: "string" };
const doc = (call, path = "/v1/a") => ({ paths: { [path]: { post: call } } });
const call = ({ sends, gets, params }) => ({
  ...(params ? { parameters: params } : {}),
  ...(sends ? { requestBody: { required: true, content: { "application/json": { schema: sends } } } } : {}),
  responses: { 200: { content: { "application/json": { schema: gets ?? { type: "object" } } } } },
});
const object = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required });
const breaks = (before, now) => apiChanges(doc(call(before)), doc(call(now))).breaks;

test("the same is fine, and so is more", () => {
  const a = { sends: object({ name: text }), gets: object({ id: text }) };
  assert.deepEqual(breaks(a, a), []);
  assert.deepEqual(
    breaks(a, {
      sends: object({ name: text, note: text }, ["name"]),
      gets: object({ id: text, more: { type: "integer" } }),
    }),
    [],
  );
});

test("a call that is gone", () => {
  assert.deepEqual(apiChanges(doc(call({})), doc(call({}), "/v1/b")).breaks, [
    "POST /v1/a: the call is gone",
  ]);
});

test("what the server wants, and an old app does not send", () => {
  assert.deepEqual(breaks({ sends: object({ a: text }) }, { sends: object({ a: text, b: text }) }), [
    "POST /v1/a: body.b is needed and may be missing",
  ]);
  assert.deepEqual(breaks({}, { params: [{ in: "query", name: "q", required: true, schema: text }] }), [
    "POST /v1/a: q is needed and may be missing",
  ]);
  assert.deepEqual(
    breaks(
      { sends: object({ get: { type: "string", enum: ["ship", "pickup"] } }) },
      { sends: object({ get: { type: "string", enum: ["ship"] } }) },
    ),
    ["POST /v1/a: body.get may be pickup"],
  );
});

test("what an old app reads, and the server no longer sends", () => {
  assert.deepEqual(breaks({ gets: object({ a: text, b: text }) }, { gets: object({ a: text }) }), [
    "POST /v1/a: answer.b is needed and may be missing",
  ]);
  assert.deepEqual(
    breaks({ gets: object({ a: text }) }, { gets: object({ a: { anyOf: [text, { type: "null" }] } }) }),
    ["POST /v1/a: answer.a may be null"],
  );
  assert.deepEqual(
    breaks(
      { gets: object({ rows: { type: "array", items: object({ cents: { type: "integer" } }) } }) },
      { gets: object({ rows: { type: "array", items: object({ cents: text }) } }) },
    ),
    ["POST /v1/a: answer.rows[].cents may be string"],
  );
});

test("a number may become a whole one, not the other way round", () => {
  const whole = { type: "integer" };
  const any = { type: "number" };
  assert.deepEqual(breaks({ gets: object({ a: any }) }, { gets: object({ a: whole }) }), []);
  assert.equal(breaks({ gets: object({ a: whole }) }, { gets: object({ a: any }) }).length, 1);
});

test("a new word in an answer is told, and does not stop anybody", () => {
  const before = doc(call({ gets: object({ status: { type: "string", enum: ["placed", "ready"] } }) }));
  const now = doc(call({ gets: object({ status: { type: "string", enum: ["placed", "ready", "lost"] } }) }));
  assert.deepEqual(apiChanges(before, now), { breaks: [], look: ["POST /v1/a: answer.status may be lost"] });
});

test("kinds that one field tells apart are compared each with its own", () => {
  const kind = (k, more) => object({ kind: { type: "string", const: k }, ...more });
  const before = { gets: { anyOf: [kind("ship", { address: text }), kind("pickup", { name: text })] } };
  assert.deepEqual(breaks(before, before), []);
  assert.deepEqual(
    breaks(before, { gets: { anyOf: [kind("ship", { address: text }), kind("pickup", { who: text })] } }),
    ["POST /v1/a: answer.name is needed and may be missing"],
  );
  const more = { gets: { anyOf: [...before.gets.anyOf, kind("courier", {})] } };
  assert.deepEqual(breaks(before, more), ["POST /v1/a: answer may be kind=courier"]);
});
