"use client";

import { listPayments, PaymentState, type Payments } from "@eightblocks/contracts";
import { Button, ButtonLink, Field, Inline, Muted, Row, Select, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { useTyped } from "../browser/use-typed";
import { paths } from "../paths";
import { PaymentStand, shopsOf } from "./payment-stand";

export interface PaymentFilter {
  readonly q?: string | undefined;
  readonly shop?: string | undefined;
  readonly state?: PaymentState | undefined;
}
/** All payments, found by what a customer can tell us (Web 10.2). */
export function PaymentList({ filter, first }: { readonly filter: PaymentFilter; readonly first: Payments }) {
  const router = useRouter();
  const go = (change: PaymentFilter) =>
    paths.admin("orders", { q: filter.q, shop: filter.shop, state: filter.state, ...change });
  const { typed, setTyped } = useTyped(filter.q ?? "", (words) => go({ q: words || undefined }));

  // What came after the first page. A new search starts without it.
  const [added, setAdded] = useState<{ readonly of: string; readonly page: Payments }>();
  const of = `${JSON.stringify(filter)}/${first.payments[0]?.number ?? ""}`;
  const later = added?.of === of ? added.page : undefined;
  const lines = [...first.payments, ...(later?.payments ?? [])];
  const { busy, wrong, run } = useCall();
  const load = () =>
    run(async () => {
      const page = await askApi(listPayments, {
        query: {
          ...(filter.q ? { q: filter.q } : {}),
          ...(filter.shop ? { shop: filter.shop } : {}),
          ...(filter.state ? { state: filter.state } : {}),
          from: lines.length,
        },
      });
      setAdded({ of, page: { ...page, payments: [...(later?.payments ?? []), ...page.payments] } });
    });

  const isFiltered = Boolean(filter.q || filter.shop || filter.state);
  return (
    <Stack gap={20}>
      <div className="finds">
        <Field
          label="Search"
          type="search"
          placeholder="Order, name, email, card"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <Select
          label="Roastery"
          value={filter.shop ?? ""}
          onChange={(e) => router.replace(go({ shop: e.target.value || undefined }), { scroll: false })}
          options={[
            { value: "", label: "All roasteries" },
            ...first.shops.map((s) => ({ value: s.slug, label: s.name })),
          ]}
        />
        <Select
          label="Status"
          value={filter.state ?? ""}
          onChange={(e) =>
            router.replace(go({ state: PaymentState.safeParse(e.target.value).data }), { scroll: false })
          }
          options={[
            { value: "", label: "Any status" },
            ...PaymentState.options.map((s) => ({ value: s, label: w.PAYMENT_STATES[s] })),
          ]}
        />
      </div>
      {lines.length === 0 ? (
        <Muted as="p" size={16}>
          {isFiltered
            ? "Nothing found. Try the last four numbers of the card, or only the first name."
            : "Nobody has paid yet."}
        </Muted>
      ) : (
        <Table
          caption="Payments"
          columns={[
            { name: "Payment", width: "14%" },
            { name: "Customer", width: "18%" },
            { name: "Roasteries", width: "32%" },
            { name: "Paid", width: "12%", right: true },
            { name: "Status", width: "13%" },
            { name: <span className="sr-only">Open</span> },
          ]}
          rows={lines.map((p) => {
            const to = paths.admin(`orders/${p.number}`);
            const open = (
              <ButtonLink key="o" look="second" small to={to} label={`Open ${p.number}, ${p.name}`}>
                Open
              </ButtonLink>
            );
            return {
              key: p.number,
              cells: [
                <Inline key="n" to={to}>
                  {p.number}
                </Inline>,
                p.name,
                shopsOf(p),
                w.usd(p.paidCents),
                <PaymentStand key="s" state={p.state} />,
                open,
              ],
              phone: {
                title: `${p.name}, ${w.usd(p.paidCents)}`,
                sub: `${p.number}, ${p.shops.map(w.shortShop).join(", ")}, ${w.PAYMENT_STATES[p.state].toLowerCase()}`,
                action: open,
              },
            };
          })}
        />
      )}
      <Row gap={18} wrap>
        {(later ?? first).more ? (
          <Button look="second" small busy={busy} onClick={load}>
            Show more
          </Button>
        ) : null}
        <Muted>Orders with a problem first, then the newest.</Muted>
      </Row>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
