// What a change of the API does to an app that somebody has on their phone already. It cannot be asked to update today, so
// the server has to go on understanding it. Compares two OpenAPI documents, ours, with the schemas written out in place.

/** @typedef {{ breaks: string[], look: string[] }} Changes */

const list = (x) => (Array.isArray(x) ? x : x === undefined ? [] : [x]);

/** A schema as the choices it leaves: "a text or nothing" is two. */
function choices(schema) {
  if (!schema) return [];
  const some = schema.anyOf ?? schema.oneOf;
  if (some) return some.flatMap(choices);
  const types = list(schema.type);
  return types.length > 1 ? types.map((type) => ({ ...schema, type })) : [schema];
}
const kindOf = (s) =>
  s.const !== undefined ? typeof s.const : s.enum ? typeof s.enum[0] : (s.type ?? "anything");
const valuesOf = (s) => (s.const !== undefined ? [s.const] : s.enum);
/** Kinds told apart by one field: { kind: "pickup", … } or { kind: "ship", … }. */
const tagOf = (s) =>
  Object.entries(s.properties ?? {})
    .map(([k, p]) => [k, valuesOf(p)])
    .filter(([, v]) => v?.length === 1)
    .map(([k, v]) => `${k}=${v[0]}`)
    .join(",");
const likest = (s, among) => {
  const alike = among.filter((o) => kindOf(o) === kindOf(s));
  const same = JSON.stringify(s);
  return (
    alike.find((o) => JSON.stringify(o) === same) ?? alike.find((o) => tagOf(o) === tagOf(s)) ?? alike[0]
  );
};

/**
 * `giver` writes, `taker` reads: for what the app sends, the app gives and the server takes; for an answer it is the other
 * way round. Everything the giver may write has to be something the taker can read.
 */
function fits(giver, taker, where, tell) {
  const takes = choices(taker);
  const gives = choices(giver);
  if (takes.length === 0 || takes.some((t) => kindOf(t) === "anything")) return;
  for (const g of gives) {
    if (kindOf(g) === "anything") continue;
    // An app has one text for each situation (`say`), and none for a new one.
    const tag = tagOf(g);
    if (tag && takes.length > 1 && !takes.some((t) => tagOf(t) === tag)) {
      tell(where, `may be ${tag}`);
      continue;
    }
    const t =
      likest(g, takes) ?? (kindOf(g) === "integer" ? takes.find((x) => kindOf(x) === "number") : undefined);
    if (!t) {
      tell(where, `may be ${kindOf(g)}`);
      continue;
    }
    const known = takes.filter((x) => kindOf(x) === kindOf(t)).map(valuesOf);
    if (known.every((v) => v !== undefined)) {
      const values = valuesOf(g);
      const strange = values ? values.filter((v) => !known.flat().includes(v)) : ["any value"];
      if (strange.length > 0) tell(where, `may be ${strange.join(", ")}`, "value");
    }
    if (g.properties || t.properties) {
      for (const name of t.required ?? []) {
        if (!(g.required ?? []).includes(name)) tell(`${where}.${name}`, "is needed and may be missing");
      }
      for (const [name, schema] of Object.entries(g.properties ?? {})) {
        const other = t.properties?.[name];
        if (other) fits(schema, other, `${where}.${name}`, tell);
      }
    }
    if (g.items && t.items) fits(g.items, t.items, `${where}[]`, tell);
  }
}

const bodyOf = (call) => call.requestBody?.content?.["application/json"]?.schema;
const answerOf = (call) => call.responses?.["200"]?.content?.["application/json"]?.schema;

/** @returns {Changes} */
export function apiChanges(before, now) {
  const breaks = [];
  const look = [];
  for (const [path, methods] of Object.entries(before.paths)) {
    for (const [method, old] of Object.entries(methods)) {
      const name = `${method.toUpperCase()} ${path}`;
      const call = now.paths[path]?.[method];
      if (!call) {
        breaks.push(`${name}: the call is gone`);
        continue;
      }
      // What the app sends as it always did.
      const sends = (where, what) => breaks.push(`${name}: ${where} ${what}`);
      for (const p of call.parameters ?? []) {
        const was = (old.parameters ?? []).find((o) => o.name === p.name && o.in === p.in);
        if (p.required && !was?.required) sends(p.name, "is needed and may be missing");
        else if (was) fits(was.schema, p.schema, p.name, sends);
      }
      if (bodyOf(call)) {
        if (bodyOf(old)) fits(bodyOf(old), bodyOf(call), "body", sends);
        else if (call.requestBody?.required) sends("body", "is needed and may be missing");
      }
      // What the app reads. A new word where it knows only some is for somebody to look at: apps show those as "other".
      if (answerOf(old)) {
        fits(answerOf(call) ?? {}, answerOf(old), "answer", (where, what, kind) =>
          (kind === "value" ? look : breaks).push(`${name}: ${where} ${what}`),
        );
        if (!answerOf(call)) breaks.push(`${name}: the answer is gone`);
      }
    }
  }
  return { breaks, look };
}
