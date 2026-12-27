"use client";

import { type LotPage, saveLot } from "@eightblocks/contracts";
import { Button, ButtonLink, Check, Field, Grid, Row, Select, SmallTitle, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { poundsOf, wholeOf } from "./typed";

type Supplier = LotPage["suppliers"][number];
type PayWhen = Supplier["payWhen"];
export const PAY_WHEN: readonly { readonly value: PayWhen; readonly label: string }[] = [
  { value: "on_order", label: "When I order" },
  { value: "on_arrival", label: "When it arrives" },
  { value: "net_15", label: "15 days after it arrives" },
  { value: "net_30", label: "30 days after it arrives" },
];
const NOBODY = "nobody";
const NEW = "new";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is known about one green coffee, and about whoever sells it (Web 16.6, "Edit"). */
export function LotForm({
  shop,
  lot,
  back,
}: {
  readonly shop: string;
  readonly lot: LotPage;
  readonly back: string;
}) {
  const router = useRouter();
  const [f, setFields] = useState({
    name: lot.name,
    code: lot.code ?? "",
    harvest: lot.harvest ?? "",
    bagLb: String(lot.bagLb),
    safetyDays: String(lot.safetyDays),
    isLast: lot.isLast,
    closed: lot.closed,
  });
  const terms = (id: string) => {
    const s = lot.suppliers.find((x) => x.id === id);
    return {
      name: s?.name ?? "",
      contact: s?.contact ?? "",
      email: s?.email ?? "",
      leadDays: String(s?.leadDays ?? 14),
      payWhen: s?.payWhen ?? ("on_order" as PayWhen),
    };
  };
  const [from, setFrom] = useState(lot.supplier?.id ?? NOBODY);
  const [t, setTerms] = useState(() => terms(lot.supplier?.id ?? NOBODY));
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const set = (part: Partial<typeof f>) => setFields({ ...f, ...part });
  const setT = (part: Partial<typeof t>) => setTerms({ ...t, ...part });

  const bagLb = poundsOf(f.bagLb);
  const spare = wholeOf(f.safetyDays);
  const lead = wholeOf(t.leadDays);
  const hasSupplier = from !== NOBODY;
  const wrongs = {
    name: f.name.trim() === "" ? "Give it a name." : null,
    bagLb: bagLb === null || bagLb <= 0 || bagLb > 2000 ? "Type a weight, like 132." : null,
    safetyDays: spare === null || spare > 60 ? "Type a number of days, 60 at most." : null,
    supplier: hasSupplier && t.name.trim() === "" ? "Who is it?" : null,
    email:
      hasSupplier && t.email.trim() !== "" && !EMAIL.test(t.email.trim())
        ? "This is no email address."
        : null,
    leadDays: hasSupplier && (lead === null || lead > 120) ? "Type a number of days, 120 at most." : null,
  };
  const show = (key: keyof typeof wrongs) => (tried ? wrongs[key] : null);
  return (
    <form
      style={{ maxWidth: 640 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.values(wrongs).some(Boolean) || bagLb === null || spare === null) return;
        void run(async () => {
          await askApi(saveLot, {
            params: { shop, id: lot.id },
            body: {
              name: f.name.trim(),
              code: f.code.trim() || null,
              harvest: f.harvest.trim() || null,
              bagLb,
              safetyDays: spare,
              isLast: f.isLast,
              closed: f.closed,
              supplier: hasSupplier
                ? {
                    id: from === NEW ? null : from,
                    name: t.name.trim(),
                    contact: t.contact.trim() || null,
                    email: t.email.trim() || null,
                    leadDays: lead ?? 14,
                    payWhen: t.payWhen,
                  }
                : null,
            },
          });
          router.push(back);
          router.refresh();
        });
      }}
    >
      <Stack gap={[32, 40]}>
        <Stack gap={18}>
          <Field
            label="Name"
            maxLength={120}
            value={f.name}
            onChange={(e) => set({ name: e.target.value })}
            wrong={show("name")}
          />
          <Grid cols={2} gap={14}>
            <Field
              label="Lot"
              optional
              maxLength={60}
              value={f.code}
              onChange={(e) => set({ code: e.target.value })}
            />
            <Field
              label="Harvested"
              optional
              maxLength={60}
              placeholder="December 2026"
              value={f.harvest}
              onChange={(e) => set({ harvest: e.target.value })}
            />
          </Grid>
          <Grid cols={2} gap={14}>
            <Field
              label="One bag weighs, lb"
              inputMode="decimal"
              value={f.bagLb}
              onChange={(e) => set({ bagLb: e.target.value })}
              wrong={show("bagLb")}
            />
            <Field
              label="Days to spare"
              inputMode="numeric"
              help="So one late truck does not empty your shelf."
              value={f.safetyDays}
              onChange={(e) => set({ safetyDays: e.target.value })}
              wrong={show("safetyDays")}
            />
          </Grid>
          <Check
            checked={f.isLast}
            onChange={(e) => set({ isLast: e.target.checked })}
            sub="We stop saying when to order it, and say when it ends."
          >
            There is no more of it to buy
          </Check>
          <Check
            checked={f.closed}
            onChange={(e) => set({ closed: e.target.checked })}
            sub="What you paid for it stays in your numbers."
          >
            It is used up. Take it off the list
          </Check>
        </Stack>
        <Stack gap={18}>
          <SmallTitle>Who sells it to you</SmallTitle>
          <Select
            label="From"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setTerms(terms(e.target.value));
            }}
            options={[
              { value: NOBODY, label: "Not set" },
              ...lot.suppliers.map((s) => ({ value: s.id, label: s.name })),
              { value: NEW, label: "Someone new" },
            ]}
          />
          {hasSupplier ? (
            <>
              <Field
                label="Company"
                maxLength={120}
                value={t.name}
                onChange={(e) => setT({ name: e.target.value })}
                wrong={show("supplier")}
              />
              <Grid cols={[1, 2]} gap={14}>
                <Field
                  label="Who you write to"
                  optional
                  maxLength={80}
                  value={t.contact}
                  onChange={(e) => setT({ contact: e.target.value })}
                />
                <Field
                  label="Email for orders"
                  optional
                  type="email"
                  autoComplete="off"
                  value={t.email}
                  onChange={(e) => setT({ email: e.target.value })}
                  wrong={show("email")}
                />
              </Grid>
              <Grid cols={2} gap={14}>
                <Field
                  label="Days until it arrives"
                  inputMode="numeric"
                  value={t.leadDays}
                  onChange={(e) => setT({ leadDays: e.target.value })}
                  wrong={show("leadDays")}
                />
                <Select
                  label="You pay"
                  value={t.payWhen}
                  onChange={(e) => setT({ payWhen: e.target.value as PayWhen })}
                  options={PAY_WHEN}
                />
              </Grid>
            </>
          ) : null}
        </Stack>
        <Stack gap={12}>
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy}>
              Save
            </Button>
            <ButtonLink look="second" to={back}>
              Cancel
            </ButtonLink>
          </Row>
        </Stack>
      </Stack>
    </form>
  );
}
