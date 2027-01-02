import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { within } from "./within";

describe("work that waits for somebody else", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("gives what came in time, and leaves no clock running", async () => {
    await expect(within(1000, async () => "here")).resolves.toBe("here");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ends when the head of an answer is here and the rest never comes", async () => {
    let isStopped = false;
    const answer = within(1000, async (stop) => {
      stop.addEventListener("abort", () => {
        isStopped = true;
      });
      await Promise.resolve();
      return new Promise<string>(() => undefined);
    });
    const said = expect(answer).rejects.toThrow("Nothing after 1000 ms");
    await vi.advanceTimersByTimeAsync(1001);
    await said;
    expect(isStopped).toBe(true);
  });

  it("says what went wrong before that", async () => {
    await expect(within(1000, () => Promise.reject(new Error("no line")))).rejects.toThrow("no line");
    expect(vi.getTimerCount()).toBe(0);
  });
});
