import type { Worker } from "@eightblocks/backend";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepGoing } from "./keep-going";

describe("the worker", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const errors: string[] = [];
  const log = { error: (what: string) => void errors.push(what) };
  const worker = (o: Partial<Worker>): Worker => ({
    sendWhatWaits: async () => 0,
    runJobs: async () => [],
    ...o,
  });

  it("goes on without a break as long as something waits", async () => {
    const waiting = [20, 20, 3, 0, 0, 0, 0, 0];
    const send = vi.fn(async () => waiting.shift() ?? 0);
    const jobs = vi.fn(async () => []);
    const going = keepGoing(worker({ sendWhatWaits: send, runJobs: jobs }), log, {
      messagesMs: 2000,
      jobsMs: 10_000,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(4000);
    expect(send).toHaveBeenCalledTimes(6);
    expect(jobs).toHaveBeenCalledTimes(1);
    await going.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(6);
  });

  it("writes an error down and goes on", async () => {
    let tries = 0;
    const send = vi.fn(async () => {
      if (++tries === 1) throw new Error("The database is away");
      return 0;
    });
    const going = keepGoing(worker({ sendWhatWaits: send }), log);
    await vi.advanceTimersByTimeAsync(2000);
    expect(errors).toEqual(["messages"]);
    expect(send).toHaveBeenCalledTimes(2);
    await going.stop();
  });

  it("finishes what it has in its hands before it stops", async () => {
    let done = false;
    const runJobs = async () => {
      await new Promise((r) => setTimeout(r, 500));
      done = true;
      return [];
    };
    const going = keepGoing(worker({ runJobs }), log);
    const stopped = going.stop();
    await vi.advanceTimersByTimeAsync(500);
    await stopped;
    expect(done).toBe(true);
  });
});
