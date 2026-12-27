import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../proxy";

/** What the API gets to read of a call that the website passes on. */
const passedOn = (headers: Record<string, string> = {}) => {
  const answer = proxy(
    new NextRequest("http://localhost:3000/v1/shop/bag?city=chicago", { method: "POST", headers }),
  );
  return {
    to: answer.headers.get("x-middleware-rewrite"),
    header: (name: string) => answer.headers.get(`x-middleware-request-${name}`),
  };
};

describe("a call that the website passes on to the API", () => {
  it("has a line of its own, so nobody meets one that the other side is just closing", () => {
    const call = passedOn({ connection: "keep-alive" });
    expect(call.to).toBe("http://127.0.0.1:4000/v1/shop/bag?city=chicago");
    expect(call.header("connection")).toBe("close");
  });

  it("carries the word that leads through every log, and no key that somebody else has written", () => {
    const call = passedOn({ "x-web-key": "a guess", "x-request-id": "mine" });
    expect(call.header("x-web-key")).toBeNull();
    expect(call.header("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });
});
