import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { type Booked, closeDay } from "./close-day";
import type { Movement } from "./movement";

const DAY = plainDate("2027-04-15");
let n = 0;
const line = (
  kind: Movement["kind"],
  ref: string | null,
  amount: number,
  more: Partial<Movement> = {},
): Movement => ({
  id: `txn_${++n}`,
  at: new Date("2027-04-15T17:00:00Z"),
  kind,
  ref,
  amount,
  fee: 0,
  ...more,
});
const booked = (kind: Booked["kind"], ref: string, amount: number, on = "2027-04-15"): Booked => ({
  kind,
  ref,
  amount,
  on: plainDate(on),
});

describe("closing a day", () => {
  it("finds nothing when both say the same, also for a payment at two shops", () => {
    const day = closeDay(
      DAY,
      [line("payment", "pi_1", 6746, { fee: 226 }), line("transfer", "payout-1", -5000)],
      [
        booked("order_paid", "pi_1", 1933),
        booked("order_paid", "pi_1", 4813),
        booked("payout", "payout-1", -5000),
      ],
    );
    expect(day).toEqual({ lines: 2, fees: 226, toOurBank: 0, differences: [] });
  });
  it("takes the invoice of a business, one line for each roaster, for one payment", () => {
    const day = closeDay(
      DAY,
      [line("payment", "pi_7", 12_485, { fee: 392 })],
      [booked("invoice_paid", "pi_7", 6293), booked("invoice_paid", "pi_7", 6192)],
    );
    expect(day.differences).toEqual([]);
  });
  it("names a payment that we never heard of, and one with another amount", () => {
    const { differences } = closeDay(
      DAY,
      [line("payment", "pi_1", 1933), line("payment", "pi_2", 2200)],
      [booked("order_paid", "pi_2", 2100)],
    );
    expect(differences).toEqual([
      { what: "payment", ref: "pi_1", theirs: 1933, ours: null },
      { what: "payment", ref: "pi_2", theirs: 2200, ours: 2100 },
    ]);
  });
  it("names what stands only in our books", () => {
    expect(closeDay(DAY, [], [booked("refund", "refund-1", -1933)]).differences).toEqual([
      { what: "refund", ref: "refund-1", theirs: null, ours: -1933 },
    ]);
  });
  it("lets a refund be here before midnight and there after it", () => {
    const later = line("refund", "refund-1", -1933, { at: new Date("2027-04-16T00:03:00Z") });
    expect(closeDay(DAY, [later], [booked("refund", "refund-1", -1933)]).differences).toEqual([]);
    expect(
      closeDay(plainDate("2027-04-16"), [later], [booked("refund", "refund-1", -1933)]).differences,
    ).toEqual([]);
  });
  it("keeps a refund and its way back apart", () => {
    const { differences } = closeDay(
      DAY,
      [line("refund_came_back", "refund-1", 1933)],
      [booked("refund", "refund-1", -1933, "2027-04-10"), booked("refund_came_back", "refund-1", 1933)],
    );
    expect(differences).toEqual([]);
  });
  it("adds up what they take, and what goes to our own bank", () => {
    const day = closeDay(
      DAY,
      [
        line("payment", "pi_1", 1000, { fee: 59 }),
        line("fee", null, -200),
        line("to_our_bank", null, -50_000),
        line("payment", "pi_0", 900, { fee: 56, at: new Date("2027-04-14T23:59:00Z") }),
      ],
      [booked("order_paid", "pi_1", 1000)],
    );
    expect(day).toEqual({ lines: 3, fees: 259, toOurBank: 50_000, differences: [] });
  });
  it("wants a dispute to be known, with its fee inside", () => {
    const taken = line("dispute", "du_1", -1929, { fee: 1500 });
    expect(closeDay(DAY, [taken], [booked("dispute", "du_1", -3429)])).toMatchObject({
      fees: 0,
      differences: [],
    });
    expect(closeDay(DAY, [taken], []).differences).toHaveLength(1);
  });
  it("does not know every kind of line, and says so", () => {
    expect(closeDay(DAY, [line("other", null, -700)], []).differences).toMatchObject([
      { what: "other", theirs: -700, ours: null },
    ]);
  });
  it("knows postage as a payment, and the tax of a shop as a transfer", () => {
    const day = closeDay(
      DAY,
      [line("payment", "pi_7", 550), line("transfer", "tax-1", -300)],
      [booked("postage_paid", "pi_7", 550), booked("tax_payout", "tax-1", -300)],
    );
    expect(day.differences).toEqual([]);
  });
  it("names a line of theirs that belongs to nothing, by its own id", () => {
    const strange = line("payment", null, 500);
    expect(closeDay(DAY, [strange], []).differences).toEqual([
      { what: "payment", ref: strange.id, theirs: 500, ours: null },
    ]);
  });
  it("does not look for a label at the payment company, and leaves other days alone", () => {
    const label = booked("label", "label-1", -550);
    const yesterday = booked("refund", "refund-9", -1933, "2027-04-14");
    expect(closeDay(DAY, [], [label, yesterday]).differences).toEqual([]);
  });
  it("adds up fees, fees of the day itself, and what went to our bank", () => {
    const day = closeDay(
      DAY,
      [
        line("payment", "pi_1", 1933, { fee: 86 }),
        line("fee", null, -200),
        line("to_our_bank", "po_1", -40_000),
        line("dispute", "dp_1", -1933, { fee: 1500 }),
      ],
      [booked("order_paid", "pi_1", 1933), booked("dispute", "dp_1", -3433)],
    );
    // The fee of a dispute is booked with the dispute.
    expect(day).toEqual({ lines: 4, fees: 286, toOurBank: 40_000, differences: [] });
  });
});
