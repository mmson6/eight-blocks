import { createHmac } from "node:crypto";
import { type Address, HelperSilent, NotSigned, plainDate, type SignedNews } from "@eightblocks/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeEasyPostLabels } from "./easypost";

// EasyPost as its documents describe it (https://docs.easypost.com, read in December 2026). It knows no key that makes a call safe to
// repeat, so this one here counts what was bought.

const SECRET = "the secret of the webhook";
const shop: Address = {
  recipient: "Blue Door Roasters",
  street: "2100 N Milwaukee Ave",
  unit: null,
  city: "Chicago",
  region: "IL",
  postalCode: "60647",
};
const dana: Address = { ...shop, recipient: "Dana Kim", street: "4200 N Lincoln Ave", postalCode: "60618" };
const size = { length: 12, width: 9, height: 4 };
const box = { from: shop, to: dana, parcel: { grams: 750, size } };

type Body = Record<string, Record<string, unknown> | undefined>;
interface TheirShipment {
  id: string;
  rates: { id: string; carrier: string; service: string; rate: string; est_delivery_days: number }[];
  tracking_code: string | null;
  selected_rate: { rate: string } | null;
  postage_label: { label_url: string } | null;
  refund_status: string | null;
  tracker: unknown;
}
class TheirSide {
  readonly calls: { method: string; path: string; body: Body }[] = [];
  readonly shipments: TheirShipment[] = [];
  readonly pickups: { id: string; reference: string; confirmation: string | null; asked: Body }[] = [];
  verification: unknown = { delivery: { success: true, errors: [] } };
  zip = "60618-1234";
  refund = "submitted";
  /** The next call with this path works, and its answer gets lost. */
  lose: RegExp | null = null;
  looksAtBatch = 0;

  answer(method: string, path: string, body: Body): [number, unknown] {
    const [, what = "", id = "", then = ""] = path.split("/");
    const no = (status: number, code: string): [number, unknown] => [status, { error: { code } }];
    if (what === "addresses") {
      const verified = "verify" in body ? { verifications: this.verification } : {};
      return [
        201,
        {
          street1: "4200 N LINCOLN AVE",
          street2: "",
          city: "CHICAGO",
          state: "IL",
          zip: this.zip,
          ...verified,
        },
      ];
    }
    if (what === "shipments" && !id) {
      const parcel = body.shipment?.parcel as Record<string, number>;
      if (!parcel.weight || !parcel.length || !parcel.width || !parcel.height)
        return no(422, "SHIPMENT.INVALID_PARAMS");
      const n = this.shipments.length + 1;
      const rate = (carrier: string, service: string, dollars: string) => ({
        id: `rate_${n}_${carrier}_${service}`,
        carrier,
        service,
        rate: dollars,
        est_delivery_days: 2,
      });
      const made: TheirShipment = {
        id: `shp_${n}`,
        rates: [
          rate("UPSDAP", "Ground", "3.10"),
          rate("USPS", "Priority", "5.40"),
          rate("USPS", SERVICE, "5.50"),
        ],
        tracking_code: null,
        selected_rate: null,
        postage_label: null,
        refund_status: null,
        tracker: null,
      };
      this.shipments.push(made);
      return [201, made];
    }
    const s = this.shipments.find((x) => x.id === id);
    if (what === "shipments" && s) {
      if (then === "buy") {
        if (s.postage_label) return no(422, "SHIPMENT.POSTAGE.EXISTS");
        const rate = s.rates.find((r) => r.id === body.rate?.id);
        if (!rate) return no(422, "SHIPMENT.RATE.INVALID");
        s.selected_rate = rate;
        s.tracking_code = `9400${s.id}`;
        s.postage_label = { label_url: `https://labels.example/${s.id}.png` };
        s.tracker = {
          id: `trk_${s.id}`,
          tracking_code: s.tracking_code,
          status: "unknown",
          est_delivery_date: "2027-04-22T00:00:00Z",
        };
      }
      if (then === "refund") s.refund_status = this.refund;
      return [200, s];
    }
    if (what === "batches") {
      if (method === "POST") return [201, { id: "batch_1", state: "creating" }];
      return [200, { id: "batch_1", state: ++this.looksAtBatch < 3 ? "creating" : "created" }];
    }
    if (what === "pickups") {
      if (!id) {
        const reference = String(body.pickup?.reference);
        this.pickups.push({
          id: `pickup_${this.pickups.length + 1}`,
          reference,
          confirmation: null,
          asked: body,
        });
      }
      const p = id ? this.pickups.find((x) => x.id === id || x.reference === id) : this.pickups.at(-1);
      if (!p) return no(404, "NOT_FOUND");
      if (then === "buy") p.confirmation = "WTC123";
      return [200, { ...p, pickup_rates: [{ carrier: "USPS", service: "NextDay" }] }];
    }
    return no(404, "NOT_FOUND");
  }
}
const SERVICE = "GroundAdvantage";

let theirs: TheirSide;
const labels = makeEasyPostLabels({ key: "EZTK1", webhook: SECRET });
beforeEach(() => {
  theirs = new TheirSide();
  vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
    const path = new URL(url).pathname.replace("/v2", "");
    const method = o.method ?? "GET";
    const body = o.body ? JSON.parse(String(o.body)) : {};
    theirs.calls.push({ method, path, body });
    const [status, answer] = theirs.answer(method, path, body);
    if (theirs.lose?.test(path)) {
      theirs.lose = null;
      throw new DOMException("The operation timed out", "TimeoutError");
    }
    return new Response(JSON.stringify(answer), { status });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const purchases = () => theirs.calls.filter((c) => c.path.endsWith("/buy")).length;

describe("an address", () => {
  const says = (delivery: unknown) => {
    theirs.verification = { delivery };
    return labels.checkAddress(dana);
  };
  it("is checked, and comes back as the mail spells it", async () => {
    expect(await labels.checkAddress(dana)).toEqual({
      says: "fine",
      spelled: {
        recipient: "Dana Kim",
        street: "4200 N LINCOLN AVE",
        unit: null,
        city: "CHICAGO",
        region: "IL",
        postalCode: "60618-1234",
      },
    });
    expect(theirs.calls[0]?.body).toMatchObject({ verify: true, address: { street1: "4200 N Lincoln Ave" } });
  });
  it("can miss its apartment, also when the mail would bring it all the same", async () => {
    const errors = [{ code: "E.SECONDARY_INFORMATION.MISSING" }];
    expect(await says({ success: true, errors })).toEqual({ says: "unit_missing" });
    expect(await says({ success: false, errors })).toEqual({ says: "unit_missing" });
    const third = await labels.checkAddress({ ...dana, unit: "Apt 3" });
    expect(third).toEqual({ says: "unknown" });
    theirs.verification = {
      delivery: { success: true, errors: [{ code: "E.SECONDARY_INFORMATION.INVALID" }] },
    };
    expect(await labels.checkAddress({ ...dana, unit: "Apt 3" })).toMatchObject({ says: "fine" });
  });
  it("can be unknown, or in another ZIP code", async () => {
    expect(await says({ success: false, errors: [{ code: "E.HOUSE_NUMBER.INVALID" }] })).toEqual({
      says: "number_unknown",
    });
    expect(await says({ success: false, errors: [{ code: "E.ADDRESS.NOT_FOUND" }] })).toEqual({
      says: "unknown",
    });
    expect(await says({ success: false, errors: ["Address not found"] })).toEqual({ says: "unknown" });
    theirs.zip = "60625";
    expect(await says({ success: true, errors: [] })).toMatchObject({
      says: "did_you_mean",
      spelled: { postalCode: "60625" },
    });
  });
  it("is not wrong because the checker sleeps", async () => {
    await expect(says({ success: false, errors: [{ code: "E.ENGINE.UNAVAILABLE" }] })).rejects.toThrow(
      HelperSilent,
    );
    await expect(says(undefined)).rejects.toThrow(HelperSilent);
  });
});

describe("a label", () => {
  it("costs what Ground Advantage costs, for a box with its size", async () => {
    expect(await labels.price(box)).toEqual({ price: 550, daysMin: 2, daysMax: 3 });
    expect(theirs.calls[0]?.body.shipment?.parcel).toEqual({ weight: 26.5, length: 12, width: 9, height: 4 });
  });
  it("is bought once, also when the answer gets lost", async () => {
    const ref = await labels.prepare({ ...box, reference: "EB-1001", on: null });
    expect(theirs.calls.at(-1)?.body.shipment).toMatchObject({
      to_address: { name: "Dana Kim", street1: "4200 N LINCOLN AVE", zip: "60618-1234" },
      reference: "EB-1001",
      options: { print_custom_1: "EB-1001" },
    });
    expect(purchases()).toBe(0);
    theirs.lose = /buy$/;
    await expect(labels.buy(ref)).rejects.toThrow(HelperSilent);
    const label = {
      ref,
      trackingNumber: "9400shp_1",
      price: 550,
      expectedOn: "2027-04-22",
      url: "https://labels.example/shp_1.png",
    };
    expect(await labels.buy(ref)).toEqual(label);
    expect(await labels.buy(ref)).toEqual(label);
    expect(purchases()).toBe(1);
  });
  it("carries the day on which the mail takes it", async () => {
    await labels.prepare({ ...box, reference: "EB-1001", on: plainDate("2027-04-22") });
    expect(theirs.calls.at(-1)?.body.shipment?.options).toEqual({
      print_custom_1: "EB-1001",
      label_date: "2027-04-22T18:00:00Z",
    });
  });
  it("goes to the address that somebody insisted on", async () => {
    theirs.verification = { delivery: { success: false, errors: [{ code: "E.ADDRESS.NOT_FOUND" }] } };
    await labels.prepare({ ...box, reference: "EB-1001", on: null });
    expect(theirs.calls.at(-1)?.body.shipment).toMatchObject({
      to_address: { street1: "4200 N Lincoln Ave" },
    });
  });
  it("gives its price back once, and nothing if nobody bought it", async () => {
    const ref = await labels.prepare({ ...box, reference: "EB-1001", on: null });
    await labels.cancel(ref);
    const refunds = () => theirs.calls.filter((c) => c.path.endsWith("/refund")).length;
    expect(refunds()).toBe(0);
    await labels.buy(ref);
    await labels.cancel(ref);
    await labels.cancel(ref);
    expect(refunds()).toBe(1);
  });
  it("is asked about again when it was refused", async () => {
    const ref = await labels.prepare({ ...box, reference: "EB-1001", on: null });
    await labels.buy(ref);
    theirs.refund = "rejected";
    await expect(labels.cancel(ref)).rejects.toThrow("EasyPost gives nothing back for shp_1: rejected");
    theirs.refund = "submitted";
    await labels.cancel(ref);
  });
  it("says what they say when they say no", async () => {
    const flat = { ...box, parcel: { grams: 750, size: { length: 0, width: 0, height: 0 } } };
    await expect(labels.price(flat)).rejects.toThrow(
      "EasyPost said 422 SHIPMENT.INVALID_PARAMS to /shipments",
    );
  });
});

describe("the mail comes for the boxes", () => {
  const ask = (refs: readonly string[]) =>
    labels.askToCollect({
      key: "visit-1",
      from: shop,
      phone: "773-555-0142",
      on: plainDate("2027-04-16"),
      refs,
    });
  it("for one", async () => {
    expect(await ask(["shp_1"])).toEqual({ confirmation: "WTC123" });
    expect(theirs.pickups[0]?.asked.pickup).toMatchObject({
      reference: "visit-1",
      shipment: { id: "shp_1" },
      address: { name: "Blue Door Roasters", phone: "773-555-0142" },
      min_datetime: "2027-04-16 08:00:00",
      max_datetime: "2027-04-16 18:00:00",
      instructions: "1 box at the counter",
    });
    expect(theirs.calls.at(-1)).toMatchObject({
      path: "/pickups/pickup_1/buy",
      body: { carrier: "USPS", service: "NextDay" },
    });
  });
  it("for several, once they are put together", async () => {
    vi.useFakeTimers();
    const asked = ask(["shp_1", "shp_2", "shp_3"]);
    await vi.runAllTimersAsync();
    expect(await asked).toEqual({ confirmation: "WTC123" });
    expect(theirs.calls.find((c) => c.path === "/batches")?.body).toEqual({
      batch: { shipments: [{ id: "shp_1" }, { id: "shp_2" }, { id: "shp_3" }] },
    });
    expect(theirs.pickups[0]?.asked.pickup).toMatchObject({ batch: { id: "batch_1" } });
    expect(theirs.pickups[0]?.asked.pickup).not.toHaveProperty("shipment");
  });
  it("once, also when the answer gets lost", async () => {
    theirs.lose = /^\/pickups$/;
    await expect(ask(["shp_1"])).rejects.toThrow(HelperSilent);
    expect(await ask(["shp_1"])).toEqual({ confirmation: "WTC123" });
    expect(await ask(["shp_1"])).toEqual({ confirmation: "WTC123" });
    expect(theirs.pickups).toHaveLength(1);
    expect(purchases()).toBe(1);
  });
});

describe("news about a box", () => {
  const sign = (text: string) => `hmac-sha256-hex=${createHmac("sha256", SECRET).update(text).digest("hex")}`;
  const tracker = (status: string, more: Record<string, unknown> = {}) => ({
    id: "trk_1",
    object: "Tracker",
    tracking_code: "94001",
    status,
    est_delivery_date: "2027-04-20T00:00:00Z",
    tracking_details: [
      {
        message: "Accepted at USPS Origin Facility",
        status: "in_transit",
        datetime: "2027-04-17T20:10:00Z",
        tracking_location: { zip: "60647" },
      },
      {
        message: "Delivered, In/At Mailbox",
        status: "delivered",
        datetime: "2027-04-19T18:40:00Z",
        tracking_location: { zip: "60618" },
      },
      {
        message: "Out for Delivery",
        status: "out_for_delivery",
        datetime: "2027-04-19T12:10:00Z",
        tracking_location: { zip: "60618" },
      },
    ],
    ...more,
  });
  const event = (result: unknown, description = "tracker.updated") =>
    JSON.stringify({ id: "evt_1", object: "Event", description, result });
  const old = (body: string): SignedNews => ({ signature: sign(body), newer: null });

  it("takes the words of the scan that belongs to the state, wherever it stands in the list", async () => {
    const body = event(tracker("delivered"));
    expect(await labels.readNews(body, old(body))).toEqual({
      eventId: "evt_1",
      trackingNumber: "94001",
      at: new Date("2027-04-19T18:40:00Z"),
      expectedOn: "2027-04-20",
      kind: "delivered",
      note: "Delivered, In/At Mailbox",
      postalCode: "60618",
    });
  });
  it.each([
    ["in_transit", "moving"],
    ["out_for_delivery", "moving"],
    ["available_for_pickup", "moving"],
    ["return_to_sender", "returning"],
    ["delivered", "delivered"],
    ["pre_transit", "other"],
    ["failure", "other"],
    ["cancelled", "other"],
  ])("%s is “%s”", async (status, kind) => {
    const body = event(tracker(status));
    expect(await labels.readNews(body, old(body))).toMatchObject({ kind });
  });
  it("trusts the day at the place of the customer more than a moment in London", async () => {
    const body = event(
      tracker("in_transit", {
        est_delivery_date: "2027-04-21T01:00:00Z",
        carrier_detail: { est_delivery_date_local: "2027-04-20" },
      }),
    );
    expect(await labels.readNews(body, old(body))).toMatchObject({ expectedOn: "2027-04-20" });
  });
  it("has nothing to do with money that came back, or with a batch", async () => {
    const body = event({ id: "rfnd_1", tracking_code: "94001", status: "refunded" }, "refund.successful");
    expect(await labels.readNews(body, old(body))).toBeNull();
  });
  it("tells what a box really weighed, and what that costs more", async () => {
    // The amounts and weights of the example in their guide.
    const bill = {
      id: "ppshp_1",
      object: "ShipmentInvoice",
      shipment_id: "shp_1",
      initially_paid_amount: "4.83000",
      adjustment_reason: "Weight",
      adjustment_amount: "1.60000",
      total_cost: "6.43000",
      captured_details: { parcel: { length: null, width: null, height: null, weight: 12.48 } },
    };
    const read = (o: object, what = "shipment.invoice.created") => {
      const body = event({ ...bill, ...o }, what);
      return labels.readNews(body, old(body));
    };
    expect(await read({})).toEqual({
      kind: "measured",
      eventId: "evt_1",
      billId: "ppshp_1",
      ref: "shp_1",
      more: 160,
      because: "Weight",
      grams: 354,
      size: null,
    });
    // After a complaint the same bill costs less, and a lighter box gives something back.
    expect(await read({ total_cost: "4.83000" }, "shipment.invoice.updated")).toMatchObject({ more: 0 });
    expect(await read({ total_cost: "4.10000" })).toMatchObject({ more: -73 });
    const parcel = { length: 4.1, width: 12, height: 9.04, weight: 14 };
    expect(await read({ captured_details: { parcel } })).toMatchObject({
      size: { length: 12, width: 9, height: 4.1 },
    });
  });
  it("comes from them, signed in the older or in the newer way", async () => {
    vi.useFakeTimers({ now: new Date("2027-04-19T18:41:00Z") });
    const body = event(tracker("delivered"));
    const at = "Mon, 19 Apr 2027 18:40:58 -0000";
    const path = "/v1/shop/webhooks/easypost";
    const newer = { signature: sign(`${at}POST${path}${body}`), at, path };
    const read = (text: string, signed: SignedNews) => labels.readNews(text, signed);
    expect(await read(body, { signature: "", newer })).toMatchObject({ kind: "delivered" });
    await expect(read(`${body} `, { signature: "", newer })).rejects.toThrow(NotSigned);
    await expect(read(`${body} `, old(body))).rejects.toThrow(NotSigned);
    await expect(read(body, { signature: "", newer: null })).rejects.toThrow(NotSigned);
    await expect(read(body, { signature: "", newer: { ...newer, path: "/" } })).rejects.toThrow(NotSigned);
    vi.setSystemTime(new Date("2027-04-19T18:47:00Z"));
    await expect(read(body, { signature: "", newer })).rejects.toThrow(NotSigned);
  });
  it("can be asked for, and the same state twice is the same news", async () => {
    const ref = await labels.prepare({ ...box, reference: "EB-1001", on: null });
    expect(await labels.look(ref)).toBeNull();
    await labels.buy(ref);
    const [mine] = theirs.shipments;
    if (mine) mine.tracker = tracker("in_transit");
    const first = await labels.look(ref);
    expect(first).toMatchObject({ kind: "moving", trackingNumber: "94001" });
    expect(await labels.look(ref)).toEqual(first);
    if (mine) mine.tracker = tracker("delivered");
    expect((await labels.look(ref))?.eventId).not.toBe(first?.eventId);
  });
});
