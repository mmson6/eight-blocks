import { createHmac, timingSafeEqual } from "node:crypto";
import {
  type Address,
  type AddressAnswer,
  type BoxMeasured,
  type BoxNews,
  type BoxToSend,
  boxSize,
  cents,
  HelperSilent,
  type LabelBought,
  NotSigned,
  orWithout,
  plainDate,
  type ShippingLabels,
  type SignedNews,
} from "@eightblocks/core";

export interface EasyPostSettings {
  readonly key: string;
  readonly webhook: string;
}

interface Rate {
  readonly id: string;
  readonly carrier: string;
  readonly service: string;
  readonly rate: string;
  readonly est_delivery_days: number | null;
}
interface Scan {
  readonly message?: string | null;
  readonly status?: string | null;
  readonly datetime?: string | null;
  readonly tracking_location?: { readonly zip?: string | null } | null;
}
interface Tracker {
  readonly id: string;
  readonly tracking_code: string;
  readonly status: string;
  readonly est_delivery_date?: string | null;
  readonly carrier_detail?: { readonly est_delivery_date_local?: string | null } | null;
  readonly tracking_details?: readonly Scan[];
}
interface Shipment {
  readonly id: string;
  readonly rates: readonly Rate[];
  readonly tracking_code: string | null;
  readonly selected_rate: Rate | null;
  readonly postage_label: { readonly label_url: string } | null;
  readonly refund_status: string | null;
  readonly tracker: Tracker | null;
}
interface EasyPostAddress {
  readonly street1: string;
  readonly street2?: string | null;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
  readonly verifications?: {
    readonly delivery?: {
      readonly success: boolean;
      /** Their guide says that some are plain sentences. */
      readonly errors: readonly ({ readonly code: string } | string)[];
    };
  };
}
interface Pickup {
  readonly id: string;
  readonly confirmation: string | null;
  readonly pickup_rates: readonly { readonly carrier: string; readonly service: string }[];
}
interface Batch {
  readonly id: string;
  readonly state: string;
}
type Method = "GET" | "POST";

/** A box that cost more than its label said, or less. Their guide shows one, with every amount as text in dollars. */
interface ShipmentInvoice {
  readonly id: string;
  readonly shipment_id: string;
  readonly initially_paid_amount: string;
  readonly total_cost: string;
  readonly adjustment_reason?: string | null;
  readonly captured_details?: {
    readonly parcel?: {
      readonly weight?: number | null;
      readonly length?: number | null;
      readonly width?: number | null;
      readonly height?: number | null;
    } | null;
  } | null;
}

/** EasyPost said no, and this is its word for it. */
class Declined extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    path: string,
  ) {
    super(`EasyPost said ${status} ${code} to ${path}`);
  }
}

const GRAMS_PER_OUNCE = 28.349523125;
/** What a page of ours calls "USPS Ground Advantage". */
const SERVICE = "GroundAdvantage";
/** How long and how often we look whether they have put several boxes together. */
const BATCH_LOOKS = 20;
const BATCH_PAUSE_MS = 500;
/** News that were signed longer ago than this could be a copy that somebody sends again. */
const OLDEST_NEWS_MINUTES = 5;

/**
 * EasyPost, over its HTTP API (https://docs.easypost.com). Only labels of the mail (USPS).
 *
 * They know no key that makes a call safe to repeat, and ask to look before a purchase is tried again
 * (https://docs.easypost.com/docs/shipments). So whatever costs money here looks first.
 */
export function makeEasyPostLabels({ key, webhook }: EasyPostSettings): ShippingLabels {
  async function ask<T>(method: Method, path: string, body?: unknown): Promise<T> {
    let response: Response;
    let answer: T & { error?: { code?: string } };
    try {
      response = await fetch(`https://api.easypost.com/v2${path}`, {
        method,
        signal: AbortSignal.timeout(method === "GET" ? 5_000 : 15_000),
        headers: {
          authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
          "content-type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (response.status === 429 || response.status >= 500) throw new HelperSilent("EasyPost");
      answer = (await response.json()) as typeof answer;
    } catch (error) {
      if (error instanceof HelperSilent) throw error;
      throw new HelperSilent("EasyPost", { cause: error });
    }
    if (!response.ok) throw new Declined(response.status, answer.error?.code ?? "", path);
    return answer;
  }

  const makeShipment = (box: BoxToSend, reference?: string, on?: string | null) =>
    ask<Shipment>("POST", "/shipments", {
      shipment: {
        from_address: theirs(box.from),
        to_address: theirs(box.to),
        // Since July 12, 2026 there is no price without a size (https://docs.easypost.com/carriers/usps-guide).
        parcel: { weight: Math.ceil((box.parcel.grams / GRAMS_PER_OUNCE) * 10) / 10, ...box.parcel.size },
        // Printed in the evening it carries the next day, because that is when the mail takes it. Noon in the middle of the country is the same day
        // everywhere in it.
        ...(reference
          ? {
              reference,
              options: { print_custom_1: reference, ...(on ? { label_date: `${on}T18:00:00Z` } : {}) },
            }
          : {}),
      },
    });

  /** One shipment, or several put together. They do that in the background. */
  async function whatToCollect(refs: readonly string[]) {
    const [first, ...others] = refs;
    if (!first) throw new RangeError("There is nothing to collect");
    if (others.length === 0) return { shipment: { id: first } };
    let batch = await ask<Batch>("POST", "/batches", { batch: { shipments: refs.map((id) => ({ id })) } });
    for (let looks = 0; batch.state === "creating"; looks++) {
      if (looks === BATCH_LOOKS) throw new HelperSilent("EasyPost");
      await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
      batch = await ask<Batch>("GET", `/batches/${batch.id}`);
    }
    if (batch.state === "creation_failed")
      throw new Error(`EasyPost cannot put ${refs.length} boxes together`);
    return { batch: { id: batch.id } };
  }

  /** What was asked for with this key before. Null: nothing. */
  const pickupOf = async (reference: string): Promise<Pickup | null> => {
    try {
      return await ask<Pickup>("GET", `/pickups/${reference}`);
    } catch (error) {
      if (error instanceof Declined && error.status === 404) return null;
      throw error;
    }
  };

  const checkAddress = async (address: Address): Promise<AddressAnswer> =>
    answerOf(
      address,
      await ask<EasyPostAddress>("POST", "/addresses", { address: theirs(address), verify: true }),
    );

  return {
    checkAddress,

    async price(box) {
      const rate = groundOf(await makeShipment(box));
      if (!rate) throw new HelperSilent("EasyPost");
      const days = rate.est_delivery_days ?? 3;
      return { price: money(rate.rate), daysMin: Math.max(1, days), daysMax: days + 1 };
    },

    async prepare({ reference, on, ...box }) {
      // The label takes the spelling of the mail. The page keeps what the customer typed.
      const known = await orWithout(() => checkAddress(box.to), null);
      const to = known?.says === "fine" ? known.spelled : box.to;
      return (await makeShipment({ ...box, to }, reference, on)).id;
    },

    async buy(ref) {
      const known = await ask<Shipment>("GET", `/shipments/${ref}`);
      const rate = groundOf(known);
      if (!rate) throw new Error("EasyPost has no Ground Advantage for this box");
      const bought = known.postage_label
        ? known
        : await ask<Shipment>("POST", `/shipments/${ref}/buy`, { rate: { id: rate.id } });
      if (!bought.tracking_code || !bought.postage_label || !bought.selected_rate)
        throw new HelperSilent("EasyPost");
      return {
        ref: bought.id,
        trackingNumber: bought.tracking_code,
        price: money(bought.selected_rate.rate),
        expectedOn: bought.tracker ? dayOf(bought.tracker) : null,
        url: bought.postage_label.label_url,
      } satisfies LabelBought;
    },

    async cancel(ref) {
      const known = await ask<Shipment>("GET", `/shipments/${ref}`);
      if (!known.postage_label || comesBack(known)) return;
      const asked = await ask<Shipment>("POST", `/shipments/${ref}/refund`);
      // "Rejected" can be a label that is too new. The same question is allowed again, so this is tried later.
      if (!comesBack(asked))
        throw new Error(`EasyPost gives nothing back for ${ref}: ${asked.refund_status}`);
    },

    async look(ref) {
      const { tracker } = await ask<Shipment>("GET", `/shipments/${ref}`);
      if (!tracker) return null;
      const at = tracker.tracking_details?.at(-1)?.datetime ?? "";
      return newsOf(`${tracker.id}:${tracker.status}:${dayOf(tracker) ?? ""}:${at}`, tracker);
    },

    async askToCollect(a) {
      const pickup =
        (await pickupOf(a.key)) ??
        (await ask<Pickup>("POST", "/pickups", {
          pickup: {
            reference: a.key,
            address: { ...theirs(a.from), phone: a.phone },
            ...(await whatToCollect(a.refs)),
            min_datetime: `${a.on} 08:00:00`,
            max_datetime: `${a.on} 18:00:00`,
            instructions: `${a.refs.length} ${a.refs.length === 1 ? "box" : "boxes"} at the counter`,
          },
        }));
      if (pickup.confirmation) return { confirmation: pickup.confirmation };
      const rate = pickup.pickup_rates.find((r) => r.carrier === "USPS");
      if (!rate) throw new HelperSilent("EasyPost");
      const { carrier, service } = rate;
      const done = await ask<Pickup>("POST", `/pickups/${pickup.id}/buy`, { carrier, service });
      if (!done.confirmation) throw new HelperSilent("EasyPost");
      return { confirmation: done.confirmation };
    },

    async readNews(body, signed) {
      if (!isTheirs(body, signed, webhook)) throw new NotSigned("This did not come from EasyPost");
      const { id, description, result } = JSON.parse(body) as {
        id: string;
        description: string;
        result?: unknown;
      };
      if (!result) return null;
      if (description.startsWith("tracker.")) return newsOf(id, result as Tracker);
      if (description.startsWith("shipment.invoice.")) return measuredIn(id, result as ShipmentInvoice);
      return null;
    },
  };
}

const theirs = (a: Address) => ({
  name: a.recipient,
  street1: a.street,
  street2: a.unit,
  city: a.city,
  state: a.region,
  zip: a.postalCode,
  country: "US",
});

const money = (dollars: string) => cents(Math.round(Number(dollars) * 100));

const groundOf = (shipment: Shipment): Rate | null =>
  shipment.rates.find((r) => r.carrier === "USPS" && r.service === SERVICE) ?? null;

/** The money for this label is on its way back, or there already. */
const comesBack = (s: Shipment): boolean => s.refund_status === "submitted" || s.refund_status === "refunded";

const letters = (text: string | null | undefined): string =>
  (text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

function answerOf(typed: Address, answer: EasyPostAddress): AddressAnswer {
  const delivery = answer.verifications?.delivery;
  if (!delivery) throw new HelperSilent("EasyPost");
  const codes = delivery.errors.map((e) => (typeof e === "string" ? e : e.code));
  // The checker is the one that does not answer, and nothing is wrong with the address.
  if (codes.some((c) => /UNAVAILABLE|UNANSWERABLE|TIMED_OUT/i.test(c))) throw new HelperSilent("EasyPost");
  // An apartment that somebody typed and the mail has not on its list is no reason to ask.
  if (!typed.unit && codes.some((c) => /SECONDARY_INFORMATION/i.test(c))) return { says: "unit_missing" };
  if (codes.some((c) => /HOUSE_NUMBER/i.test(c))) return { says: "number_unknown" };
  if (!delivery.success) return { says: "unknown" };
  const spelled: Address = {
    recipient: typed.recipient,
    street: answer.street1,
    unit: answer.street2 || null,
    city: answer.city,
    region: answer.state,
    postalCode: answer.zip,
  };
  const otherPlace =
    letters(answer.city) !== letters(typed.city) || answer.zip.slice(0, 5) !== typed.postalCode.slice(0, 5);
  return otherPlace ? { says: "did_you_mean", spelled } : { says: "fine", spelled };
}

const KINDS: Readonly<Record<string, BoxNews["kind"]>> = {
  in_transit: "moving",
  out_for_delivery: "moving",
  available_for_pickup: "moving",
  delivered: "delivered",
  return_to_sender: "returning",
};

const dayOf = (t: Tracker) => {
  const day = t.carrier_detail?.est_delivery_date_local ?? t.est_delivery_date;
  return day ? plainDate(day.slice(0, 10)) : null;
};

/** Their list of scans is not always in order, so the state is what stands above it, and the words are those of the scan that belongs to it. */
function newsOf(eventId: string, t: Tracker): BoxNews {
  const scans = t.tracking_details ?? [];
  const scan = scans.findLast((s) => s.status === t.status) ?? scans.at(-1);
  return {
    eventId,
    trackingNumber: t.tracking_code,
    at: scan?.datetime ? new Date(scan.datetime) : new Date(),
    expectedOn: dayOf(t),
    kind: KINDS[t.status] ?? "other",
    note: scan?.message ?? null,
    postalCode: scan?.tracking_location?.zip ?? null,
  };
}

/** https://support.easypost.com/hc/en-us/articles/360044651451-Shipment-Invoices-Adjustments-to-your-original-label-costs */
function measuredIn(eventId: string, bill: ShipmentInvoice): BoxMeasured {
  const { weight, length, width, height } = bill.captured_details?.parcel ?? {};
  return {
    kind: "measured",
    eventId,
    billId: bill.id,
    ref: bill.shipment_id,
    more: cents(money(bill.total_cost) - money(bill.initially_paid_amount)),
    because: bill.adjustment_reason ?? "",
    grams: weight ? Math.round(weight * GRAMS_PER_OUNCE) : null,
    size: length && width && height ? boxSize([length, width, height]) : null,
  };
}

/**
 * They sign with the secret of the webhook. The newer way covers the time, "POST", the path and the text
 * (https://support.easypost.com/hc/en-us/articles/39826034964237-Webhook-HMAC-Validation), the older one only the text.
 */
function isTheirs(body: string, signed: SignedNews, webhook: string): boolean {
  const matches = (text: string, signature: string): boolean => {
    const digest = createHmac("sha256", webhook.normalize("NFKD")).update(text, "utf8").digest("hex");
    const wanted = Buffer.from(`hmac-sha256-hex=${digest}`);
    const got = Buffer.from(signature.toLowerCase());
    return wanted.length === got.length && timingSafeEqual(wanted, got);
  };
  if (!signed.newer) return matches(body, signed.signature);
  const { signature, at, path } = signed.newer;
  const minutes = Math.abs(Date.now() - Date.parse(at)) / 60_000;
  return minutes <= OLDEST_NEWS_MINUTES && matches(`${at}POST${path}${body}`, signature);
}
