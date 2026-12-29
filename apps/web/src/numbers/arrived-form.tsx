"use client";

import { type ArrivedPage, greenArrived } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Field,
  Grid,
  Inline,
  Muted,
  Note,
  Row,
  Select,
  Stack,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsOf, inField, poundsOf } from "./typed";

const NEW = "new";
const NOBODY = "";

/** What we read on the invoice, for one of its coffees. */
export interface FromInvoice {
  readonly receiptId: string;
  readonly seller: string | null;
  readonly on: string | null;
  readonly name: string;
  readonly pounds: number;
  /** Empty, if the paper is not in dollars. */
  readonly centsPerLb: number | null;
  readonly currency: string | null;
  /** The page for the next coffee on the same paper. */
  readonly next: string | null;
}

/** Green stands in the shop (Web 16.8). The delivery is a part of what a pound costs. */
export function ArrivedForm({
  shop,
  page: p,
  lot: first,
  invoice,
  back,
}: {
  readonly shop: string;
  readonly page: ArrivedPage;
  readonly lot: string | null;
  readonly invoice: FromInvoice | null;
  readonly back: string;
}) {
  const router = useRouter();
  const start =
    p.lots.find((l) => l.id === first) ??
    (invoice ? null : (p.lots.find((l) => l.waits) ?? p.lots[0] ?? null));
  const known = (id: string) => {
    const l = p.lots.find((x) => x.id === id);
    return {
      supplier: l?.supplierId ?? NOBODY,
      pounds: String(l?.waits?.pounds ?? l?.bagLb ?? ""),
      price: inField(l?.waits?.centsPerLb ?? l?.centsPerLb),
      code: "",
    };
  };
  const [lotId, setLotId] = useState(start?.id ?? NEW);
  const [f, setFields] = useState(() => {
    const usual = known(start?.id ?? NEW);
    const seller = invoice?.seller?.toLowerCase();
    const same = seller ? p.suppliers.find((s) => s.name.toLowerCase() === seller) : undefined;
    return {
      ...usual,
      ...(invoice ? { pounds: String(invoice.pounds), price: inField(invoice.centsPerLb) } : {}),
      supplier: usual.supplier || same?.id || (invoice?.seller ? NEW : NOBODY),
      name: invoice?.name ?? "",
      supplierName: invoice?.seller ?? "",
      delivery: "",
      on: invoice?.on && invoice.on <= p.today ? invoice.on : (start?.waits?.arrivedOn ?? p.today),
      paid: false,
    };
  });
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const set = (part: Partial<typeof f>) => setFields({ ...f, ...part });

  const lot = p.lots.find((l) => l.id === lotId) ?? null;
  const pounds = poundsOf(f.pounds);
  const price = centsOf(f.price);
  const delivery = f.delivery.trim() === "" ? 0 : centsOf(f.delivery);
  const wrongs = {
    name: lot === null && f.name.trim() === "" ? "What is it called?" : null,
    supplier: f.supplier === NEW && f.supplierName.trim() === "" ? "Who sold it to you?" : null,
    pounds: pounds === null || pounds <= 0 ? "Type a weight, like 198." : null,
    price: price === null || price < 1 || price > 100_000 ? "Type what a pound cost, like $7.40." : null,
    delivery: delivery === null ? "Type an amount, or leave it empty." : null,
    on: f.on === "" ? "Choose a day." : f.on > p.today ? "This day is still to come." : null,
  };
  const show = (key: keyof typeof wrongs) => (tried ? wrongs[key] : null);

  // What a pound really cost, and what that does to a bag.
  const aPound =
    pounds !== null && pounds > 0 && price !== null && price > 0 && delivery !== null
      ? Math.round((pounds * price + delivery) / pounds)
      : null;
  const change = aPound !== null && lot?.centsPerLb != null ? aPound - lot.centsPerLb : null;
  const bagChange = change !== null && lot?.bag ? Math.round(change * lot.bag.greenLb) : 0;
  const left = lot?.bag?.left ?? null;
  return (
    <form
      style={{ maxWidth: 640 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.values(wrongs).some(Boolean) || pounds === null || price === null || delivery === null)
          return;
        void run(async (key) => {
          await askApi(
            greenArrived,
            {
              params: { shop },
              body: {
                purchaseId: lot?.waits?.id ?? null,
                lotId: lot?.id ?? null,
                ...(lot ? {} : { name: f.name.trim() }),
                supplierId: f.supplier === NEW || f.supplier === NOBODY ? null : f.supplier,
                ...(f.supplier === NEW ? { supplierName: f.supplierName.trim() } : {}),
                pounds,
                centsPerLb: price,
                deliveryCents: delivery,
                on: f.on,
                code: f.code.trim() || null,
                receiptId: invoice?.receiptId ?? null,
                paid: f.paid,
              },
            },
            { key },
          );
          router.push(invoice?.next ?? back);
          router.refresh();
        });
      }}
    >
      <Stack gap={18}>
        {lot?.waits?.arrivedOn ? (
          <Note title="It is here, and only the price is missing" live={false}>
            <span>
              {lot.waits.pounds.toLocaleString("en-US")} lb arrived on {w.day(lot.waits.arrivedOn, p.today)}
              {lot.waits.by ? `, says ${lot.waits.by}` : ""}.
            </span>
          </Note>
        ) : null}
        <Grid cols={[1, 2]} gap={14}>
          <Select
            label="Coffee"
            value={lotId}
            onChange={(e) => {
              setLotId(e.target.value);
              set(known(e.target.value));
            }}
            options={[
              ...p.lots.map((l) => ({ value: l.id, label: l.name })),
              { value: NEW, label: "Something new" },
            ]}
          />
          <Select
            label="From"
            value={f.supplier}
            onChange={(e) => set({ supplier: e.target.value })}
            options={[
              { value: NOBODY, label: "Not set" },
              ...p.suppliers.map((s) => ({ value: s.id, label: s.name })),
              { value: NEW, label: "Someone new" },
            ]}
          />
          {lot === null ? (
            <Field
              label="What it is called"
              maxLength={120}
              placeholder="Kenya Nyeri"
              value={f.name}
              onChange={(e) => set({ name: e.target.value })}
              wrong={show("name")}
            />
          ) : null}
          {f.supplier === NEW ? (
            <Field
              label="Who sold it"
              maxLength={120}
              value={f.supplierName}
              onChange={(e) => set({ supplierName: e.target.value })}
              wrong={show("supplier")}
            />
          ) : null}
        </Grid>
        <Grid cols={[2, 3]} gap={14}>
          <Field
            label="Pounds"
            inputMode="decimal"
            value={f.pounds}
            onChange={(e) => set({ pounds: e.target.value })}
            wrong={show("pounds")}
          />
          <Field
            label="A pound"
            inputMode="decimal"
            placeholder="$7.40"
            value={f.price}
            onChange={(e) => set({ price: e.target.value })}
            help={invoice?.currency ? `The paper is in ${invoice.currency}. Type it in dollars.` : undefined}
            wrong={show("price")}
          />
          <Field
            label="Delivery"
            optional
            inputMode="decimal"
            placeholder="$0"
            value={f.delivery}
            onChange={(e) => set({ delivery: e.target.value })}
            wrong={show("delivery")}
          />
        </Grid>
        <Grid cols={2} gap={14}>
          <Field
            label="Arrived on"
            type="date"
            max={p.today}
            value={f.on}
            onChange={(e) => set({ on: e.target.value })}
            wrong={show("on")}
          />
          <Field
            label="Lot"
            optional
            maxLength={60}
            placeholder={lot?.code ?? ""}
            value={f.code}
            onChange={(e) => set({ code: e.target.value })}
          />
        </Grid>
        {aPound === null ? null : (
          <Note icon="bean" title={`Beans now cost ${w.usd(aPound)} a pound${lot ? ` for ${lot.word}` : ""}`}>
            <span>
              {delivery ? "The delivery is in it. " : ""}
              {change === null
                ? "From now on we know what a bag of it leaves."
                : change === 0
                  ? "Same as before, so nothing on your price pages changes."
                  : `That is ${w.usd(Math.abs(change))} ${change > 0 ? "more" : "less"} than before.${
                      lot?.bag && bagChange !== 0
                        ? ` A 12 oz bag of ${lot.bag.coffee} leaves ${
                            left === null
                              ? `${Math.abs(bagChange)}¢ ${bagChange > 0 ? "less" : "more"}`
                              : `${w.usd(left - bagChange)} instead of ${w.usd(left)}`
                          } at your counter.`
                        : ""
                    }`}
            </span>
          </Note>
        )}
        <Check
          checked={f.paid}
          onChange={(e) => set({ paid: e.target.checked })}
          sub="Then it is in your costs, too, and in the cash plan as paid."
        >
          It is paid already
        </Check>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            {invoice?.next ? "Save, next coffee" : "Save"}
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
        </Row>
        {invoice ? (
          <Muted>We read this on your invoice. Please compare it once. The paper stays with it.</Muted>
        ) : (
          <Muted>
            Or <Inline to={paths.shop(shop, "costs/receipt")}>take a photo of the invoice</Inline> and we fill
            this in.
          </Muted>
        )}
      </Stack>
    </form>
  );
}
