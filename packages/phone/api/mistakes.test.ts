import { beforeEach, describe, expect, it, vi } from "vitest";

const here = vi.hoisted(() => ({
  kept: new Map<string, unknown>(),
  told: [] as { place: string; said: string }[],
}));
vi.mock("../platform/kept-value", () => ({
  keptValue: (key: string) => here.kept.get(key),
  keep: (key: string, value: unknown) => (value === null ? here.kept.delete(key) : here.kept.set(key, value)),
}));
// Each start loads all of its modules anew, and the calls of our server are thousands of lines.
vi.mock("@eightblocks/contracts", () => ({ tellMistake: {} }));
vi.mock("./ask", () => ({
  ApiError: class ApiError extends Error {},
  ask: async (_: unknown, { body }: { body: { place: string; said: string } }) => {
    here.told.push({ place: body.place, said: body.said });
  },
}));

/** One start of the app: nothing is in its memory yet. */
async function start(isDev = false) {
  vi.resetModules();
  const { hearOfMistakes, nowAt } = await import("./mistakes");
  const { ApiError } = await import("./ask");
  const closed: unknown[] = [];
  let hears = (error: unknown, isFatal?: boolean): void => void (isFatal && closed.push(error));
  let forgotten: (id: number, error: unknown) => void = () => undefined;
  hearOfMistakes(
    {
      ErrorUtils: {
        getGlobalHandler: () => hears,
        setGlobalHandler: (h) => {
          hears = h;
        },
      },
      HermesInternal: {
        enablePromiseRejectionTracker: (how) => {
          forgotten = how.onUnhandled;
        },
      },
    },
    isDev,
  );
  nowAt("/order/EB-1042-A");
  return {
    ApiError: ApiError as unknown as new (says: string) => Error,
    closed,
    stops: (error: unknown, isFatal = true) => hears(error, isFatal),
    forgets: (error: unknown) => forgotten(1, error),
  };
}

describe("what stops behind a button", () => {
  beforeEach(() => {
    here.kept.clear();
    here.told.length = 0;
  });

  it("closes the app, and the next start tells us, once", async () => {
    const app = await start();
    app.stops(new TypeError("x is not a function"));
    expect(app.closed).toHaveLength(1);
    // Nothing leaves a phone in the moment in which it closes an app.
    expect(here.told).toEqual([]);
    await start();
    expect(here.told).toEqual([{ place: "/order/…", said: "TypeError: x is not a function" }]);
    await start();
    expect(here.told).toHaveLength(1);
  });

  it("is told at once when the app goes on", async () => {
    const app = await start();
    app.stops(new Error("half of it"), false);
    expect(here.told).toHaveLength(1);
    expect(app.closed).toEqual([]);
  });

  it("is ours only if we have made it", async () => {
    const app = await start();
    app.forgets(new TypeError("Network request failed"));
    app.forgets(new Error("The sheet was closed"));
    app.forgets(new app.ApiError("away"));
    expect(here.told).toEqual([]);
    app.forgets(new TypeError("undefined is not an object"));
    expect(here.told).toHaveLength(1);
  });

  it("stays on the phone of somebody who does not want to tell us", async () => {
    here.kept.set("tell_mistakes", false);
    const app = await start();
    app.stops(new TypeError("x is not a function"));
    await start();
    expect(here.told).toEqual([]);
  });
});
