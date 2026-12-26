import { describe, expect, it, vi } from "vitest";
import { HelperSilent } from "../ports/helper-silent";
import { allOf, oneByOne, SomeFailed, whatFailed } from "./one-by-one";

const failing = (...bad: readonly string[]) =>
  vi.fn(async (id: string) => {
    if (bad.includes(id)) throw new Error(`${id} is broken`);
    return 1;
  });
const errorOf = async (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => null,
    (error: unknown) => error,
  );

describe("one by one", () => {
  it("counts what was done", async () => {
    expect(await oneByOne(["a", "b", "c"], failing())).toBe(3);
    expect(await oneByOne(["a", "b", "c"], async (id) => (id === "b" ? 5 : 0))).toBe(5);
    expect(await oneByOne(["a", "b"], async () => {})).toBe(0);
    expect(await oneByOne([], failing())).toBe(0);
  });

  it("one that fails does not hold up the others, and is told at the end", async () => {
    const work = failing("b", "d");
    const error = await errorOf(oneByOne(["a", "b", "c", "d", "e"], work));
    expect(work.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(error).toBeInstanceOf(SomeFailed);
    expect((error as Error).message).toBe("2 of 5 failed: b is broken");
    expect(whatFailed(error).map((e) => (e as Error).message)).toEqual(["b is broken", "d is broken"]);
  });

  it("does not ask a company again and again that does not answer", async () => {
    const work = vi.fn(async (id: string) => {
      if (id !== "b") throw new HelperSilent("stripe");
    });
    const error = await errorOf(oneByOne(["a", "b", "c", "d", "e", "f", "g"], work));
    // It answered for b, so it was only slow for a. After c, d and e nobody asks any more.
    expect(work.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "d", "e"]);
    expect((error as Error).message).toBe("4 of 7 failed, 2 have to wait: stripe does not answer");
  });

  it("goes on when the mistakes are our own, however many there are", async () => {
    const work = failing("a", "b", "c", "d", "e");
    await errorOf(oneByOne(["a", "b", "c", "d", "e", "f"], work));
    expect(work).toHaveBeenCalledTimes(6);
  });
});

describe("all of", () => {
  it("does every step, whatever became of the one before", async () => {
    const last = vi.fn(async () => 7);
    const first = () => oneByOne(["a", "b"], failing("b"));
    const error = await errorOf(
      allOf(
        first,
        async () => {
          throw new Error("second");
        },
        last,
      ),
    );
    expect(last).toHaveBeenCalledOnce();
    expect((error as Error).message).toBe("1 of 2 failed: b is broken; second");
    expect(whatFailed(error).map((e) => (e as Error).message)).toEqual(["b is broken", "second"]);
    expect(await allOf(last, async () => "a word", last)).toBe(14);
  });

  it("does the last step also when a company was silent in all the others", async () => {
    const silent = async () => {
      throw new HelperSilent("stripe");
    };
    const last = vi.fn(async () => 1);
    await errorOf(allOf(silent, silent, silent, silent, last));
    expect(last).toHaveBeenCalledOnce();
  });

  it("is one mistake when there was one", () => {
    const one = new Error("one");
    expect(whatFailed(one)).toEqual([one]);
  });
});
