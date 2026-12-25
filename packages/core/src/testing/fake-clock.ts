import type { Clock } from "../shared/clock";

/** A clock that only moves when the test says so. */
export class FakeClock implements Clock {
  private current: Date;

  constructor(start: Date | string = "2026-11-12T15:00:00Z") {
    this.current = new Date(start);
  }

  now(): Date {
    return new Date(this.current);
  }

  set(to: Date | string): void {
    this.current = new Date(to);
  }

  advanceDays(days: number): void {
    this.current = new Date(this.current.getTime() + days * 86_400_000);
  }
}
