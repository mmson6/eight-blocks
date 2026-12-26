import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { under, walkAround } from "./load.mjs";

test("the time under which so many pages came", () => {
  const times = Array.from({ length: 100 }, (_, n) => 100 - n);
  assert.equal(under(times, 50), 51);
  assert.equal(under(times, 95), 96);
  assert.equal(under([], 95), 0);
});

test("walks from page to page, and says which one did not come", async () => {
  const seen = new Set();
  const pages = {
    "/": '<a href="/chicago/coffee">Coffee</a><a href="/chicago/roasters">Roasters</a><a href="/help">Help</a>',
    "/chicago/coffee": '<a href="/chicago/coffee/blue-door/guji">Guji</a>',
    "/chicago/roasters": '<a href="/chicago/roasters/blue-door">Blue Door</a>',
    "/chicago/coffee/blue-door/guji": "Guji",
  };
  const server = createServer((request, response) => {
    seen.add(request.url);
    response.writeHead(pages[request.url] ? 200 : 500);
    response.end(pages[request.url] ?? "");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    const { times, wrong } = await walkAround(`http://127.0.0.1:${server.address().port}`, 2, 0.3, {
      pause: 5,
    });
    assert.ok(times.length > 10);
    assert.deepEqual([...seen].sort(), [...Object.keys(pages), "/chicago/roasters/blue-door"].sort());
    assert.deepEqual([...new Set(wrong)], ["500 /chicago/roasters/blue-door"]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
