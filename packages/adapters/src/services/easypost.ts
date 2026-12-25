import { createHmac, timingSafeEqual } from "node:crypto";
import {
  type Address,
  type AddressAnswer,
  type BoxNews,
  cents,
  HelperSilent,
  type LabelBought,
  NotSigned,
  plainDate,
  type ShippingLabels,
} from "@hereabouts/core";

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
interface Shipment {
  readonly id: string;
  readonly rates: readonly Rate[];
  readonly tracking_code: string | null;
  readonly selected_rate: Rate | null;
  readonly postage_label: { readonly label_url: string } | null;
  readonly tracker: { readonly est_delivery_date: string | null } | null;
}
interface EasyPostAddress {
  readonly name?: string;
  readonly street1: string;
  readonly street2?: string | null;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
  readonly verifications?: {
    readonly delivery?: { readonly success: boolean; readonly errors: readonly { readonly code: string }[] };
  };
}

const GRAMS_PER_OUNCE = 28.349523125;

/** EasyPost, over its HTTP API (https://docs.easypost.com). Only labels of the mail (USPS). */
export function makeEasyPostLabels({ key, webhook }: EasyPostSettings): ShippingLabels {
  async function ask<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`https://api.easypost.com/v2${path}`, {
        method,
        signal: AbortSignal.timeout(method === "GET" ? 5_000 : 15_000),
        headers: {
          authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
          "content-type": "application/json",
          ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new HelperSilent("EasyPost", { cause: error });
    }
    if (response.status === 429 || response.status >= 500) throw new HelperSilent("EasyPost");
    const answer = (await response.json()) as T & { error?: { code?: string } };
    if (!response.ok)
      throw new Error(`EasyPost said ${response.status} ${answer.error?.code ?? ""} to ${path}`);
    return answer;
  }

  const shipment = (
    box: { from: Address; to: Address; grams: number; reference?: string },
    idempotencyKey?: string,
  ) =>
    ask<Shipment>(
      "POST",
      "/shipments",
      {
        shipment: {
          from_address: theirs(box.from),
          to_address: theirs(box.to),
          parcel: { weight: Math.ceil((box.grams / GRAMS_PER_OUNCE) * 10) / 10 },
          ...(box.reference ? { reference: box.reference, options: { print_custom_1: box.reference } } : {}),
        },
      },
      idempotencyKey,
    );

  return {
    async checkAddress(address) {
      const answer = await ask<EasyPostAddress>("POST", "/addresses", {
        address: { ...theirs(address), verify: true },
      });
      return answerOf(address, answer);
    },

    async price(box) {
      const best = cheapest(await shipment(box));
      const days = best.est_delivery_days ?? 3;
      return { price: money(best.rate), daysMin: Math.max(1, days), daysMax: days + 1 };
    },

    async buy(box) {
      const made = await shipment(box, `${box.key}:make`);
      const best = cheapest(made);
      const bought = await ask<Shipment>(
        "POST",
        `/shipments/${made.id}/buy`,
        { rate: { id: best.id } },
        `${box.key}:buy`,
      );
      if (!bought.tracking_code || !bought.postage_label) throw new HelperSilent("EasyPost");
      const expected = bought.tracker?.est_delivery_date?.slice(0, 10);
      return {
        ref: bought.id,
        trackingNumber: bought.tracking_code,
        price: money(bought.selected_rate?.rate ?? best.rate),
        expectedOn: expected ? plainDate(expected) : null,
        url: bought.postage_label.label_url,
      } satisfies LabelBought;
    },

    async cancel(ref) {
      await ask("POST", `/shipments/${ref}/refund`);
    },

    async askToCollect(a) {
      const pickup = await ask<{ id: string; pickup_rates: readonly { carrier: string; service: string }[] }>(
        "POST",
        "/pickups",
        {
          pickup: {
            address: theirs(a.from),
            shipment: a.refs[0] ? { id: a.refs[0] } : undefined,
            min_datetime: `${a.on} 08:00:00`,
            max_datetime: `${a.on} 18:00:00`,
            instructions: `${a.refs.length} boxes at the counter`,
          },
        },
        `${a.key}:make`,
      );
      const rate = pickup.pickup_rates.find((r) => r.carrier === "USPS") ?? pickup.pickup_rates[0];
      if (!rate) throw new HelperSilent("EasyPost");
      const done = await ask<{ confirmation: string }>(
        "POST",
        `/pickups/${pickup.id}/buy`,
        rate,
        `${a.key}:buy`,
      );
      return { confirmation: done.confirmation };
    },

    async readNews(body, signature) {
      // They sign the text with the secret of the webhook, after "hmac-sha256-hex=".
      const secret = webhook.normalize("NFKD");
      const wanted = Buffer.from(
        `hmac-sha256-hex=${createHmac("sha256", secret).update(body).digest("hex")}`,
      );
      const got = Buffer.from(signature);
      if (wanted.length !== got.length || !timingSafeEqual(wanted, got)) {
        throw new NotSigned("This did not come from EasyPost");
      }
      return newsOf(JSON.parse(body) as TrackerEvent);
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

function cheapest(shipment: Shipment): Rate {
  const usps = shipment.rates.filter((r) => r.carrier === "USPS");
  const best = [...usps].sort((a, b) => Number(a.rate) - Number(b.rate))[0];
  if (!best) throw new HelperSilent("EasyPost");
  return best;
}

const letters = (text: string | null | undefined): string =>
  (text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

function answerOf(typed: Address, answer: EasyPostAddress): AddressAnswer {
  const delivery = answer.verifications?.delivery;
  const codes = delivery?.errors.map((e) => e.code) ?? [];
  if (codes.some((c) => /SECONDARY|UNIT|APARTMENT/i.test(c))) return { says: "unit_missing" };
  if (codes.some((c) => /HOUSE_NUMBER/i.test(c))) return { says: "number_unknown" };
  if (!delivery?.success) return { says: "unknown" };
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

interface TrackerEvent {
  readonly id: string;
  readonly result?: {
    readonly tracking_code?: string;
    readonly status?: string;
    readonly est_delivery_date?: string | null;
    readonly tracking_details?: readonly { readonly message?: string; readonly datetime?: string }[];
  };
}

const KINDS: Readonly<Record<string, BoxNews["kind"]>> = {
  in_transit: "moving",
  out_for_delivery: "moving",
  available_for_pickup: "moving",
  delivered: "delivered",
  return_to_sender: "returning",
};

function newsOf(event: TrackerEvent): BoxNews {
  const last = event.result?.tracking_details?.at(-1);
  const expected = event.result?.est_delivery_date?.slice(0, 10);
  return {
    eventId: event.id,
    trackingNumber: event.result?.tracking_code ?? "",
    at: last?.datetime ? new Date(last.datetime) : new Date(),
    expectedOn: expected ? plainDate(expected) : null,
    kind: KINDS[event.result?.status ?? ""] ?? "other",
    note: last?.message ?? null,
  };
}
