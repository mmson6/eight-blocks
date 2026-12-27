"use client";

import { addBusinessAccount, type CompanyKind } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Field,
  Grid,
  Muted,
  Panel,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { useAddress } from "../business/use-address";
import { asInput, noAddress, type TypedAddress } from "../checkout/address-fields";
import { paths } from "../paths";
import { DAYS_WRONG, PayTerms, type TermsTyped, termsOf } from "./pay-terms";

const KINDS = Object.entries(w.COMPANY_KINDS).map(([value, label]) => ({ value, label }));
const GRINDS = Object.entries(w.GRINDS).map(([value, label]) => ({ value, label: w.sentence(label) }));

/** "Add an account" (Web 13.4): a business that the shop has already. */
export function AddAccount({
  shop,
  name: ourName,
  region,
  today,
}: {
  readonly shop: string;
  readonly name: string;
  /** Most of their cafés are in the same state. */
  readonly region: string;
  readonly today: string;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [d, setD] = useState({
    name: "",
    kind: "cafe" as CompanyKind,
    email: "",
    phone: "",
    grind: "whole_bean",
    deliverNote: "",
    sellsItOn: true,
    certificateFrom: "",
    note: "",
  });
  const [terms, setTerms] = useState<TermsTyped>({ pays: "delivery", days: "30" });
  const set = (change: Partial<typeof d>) => {
    setD({ ...d, ...change });
    setWrong("");
  };
  const send = (how: { readonly address: TypedAddress; readonly overruled: boolean }) => {
    const gaps: Record<string, string> = {};
    if (!d.name.trim()) gaps.company = "What is it called?";
    if (!/^\S+@\S+\.\S+$/.test(d.email.trim())) gaps.email = "An email address, please.";
    if (!a.isWhole(how.address, gaps)) return;
    const pay = termsOf(terms);
    if (!pay) return setWrong(DAYS_WRONG);
    if (d.certificateFrom > today) return setWrong("The day on the certificate cannot be after today.");
    void run(
      async (key) => {
        const { id } = await askApi(
          addBusinessAccount,
          {
            params: { shop },
            body: {
              name: d.name.trim(),
              kind: d.kind,
              drinkers: null,
              sellsItOn: d.sellsItOn,
              address: asInput(how.address, d.name),
              deliverNote: d.deliverNote.trim() || null,
              email: d.email.trim(),
              phone: d.phone.trim() || null,
              grind: d.grind as "whole_bean",
              ...pay,
              certificateFrom: d.sellsItOn && d.certificateFrom ? d.certificateFrom : null,
              note: d.note.trim() || null,
            },
          },
          { key },
        );
        router.push(paths.shop(shop, `wholesale/accounts/${id}`));
      },
      (error) => a.says(error),
    );
  };
  const a = useAddress(noAddress(region), send);
  return (
    <Split
      width={320}
      gap={[28, 56]}
      side={
        <Panel>
          <Stack gap={8}>
            <SmallTitle as="h2">What they get</SmallTitle>
            <Muted as="p">
              An email from us in your name: {ourName} takes their orders here now. If they like, they sign in
              and order by themselves. If not, you type their orders in, and they still get every email and
              invoice.
            </Muted>
          </Stack>
        </Panel>
      }
    >
      <form
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          send({ address: a.address, overruled: false });
        }}
      >
        <Stack gap={[20, 26]}>
          {a.note}
          <Grid cols={[1, 2]} gap={14}>
            <Field
              label="Business name"
              name="company"
              maxLength={100}
              value={d.name}
              wrong={a.missing.company}
              onChange={(e) => set({ name: e.target.value })}
            />
            <Select
              label="What kind"
              value={d.kind}
              options={KINDS}
              onChange={(e) => {
                const kind = e.target.value as CompanyKind;
                set({ kind, sellsItOn: kind !== "office" });
              }}
            />
            <Field
              label="Email for orders and invoices"
              name="email"
              type="email"
              value={d.email}
              wrong={a.missing.email}
              onChange={(e) => set({ email: e.target.value })}
            />
            <Field
              label="Phone"
              optional
              type="tel"
              maxLength={30}
              value={d.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
          </Grid>
          {a.fields}
          <Grid cols={[1, 2]} gap={14}>
            <Field
              label="At the door"
              optional
              maxLength={300}
              value={d.deliverNote}
              onChange={(e) => set({ deliverNote: e.target.value })}
              help="A back door, or hours when somebody is there."
            />
            <Select
              label="Grind"
              value={d.grind}
              options={GRINDS}
              onChange={(e) => set({ grind: e.target.value })}
            />
          </Grid>
          <PayTerms
            value={terms}
            onChange={(t) => {
              setTerms(t);
              setWrong("");
            }}
          />
          <Choices
            name="resell"
            legend="Do they sell the coffee on?"
            value={d.sellsItOn ? "yes" : "no"}
            onChange={(v) => set({ sellsItOn: v === "yes" })}
            options={[
              {
                value: "yes",
                title: "Yes, by the bag or cup",
                detail: "No sales tax, if you hold their certificate",
              },
              { value: "no", title: "No, they drink it", detail: "Sales tax stands on their invoice" },
            ]}
          />
          {d.sellsItOn ? (
            <Field
              label="Day on their resale certificate"
              optional
              type="date"
              max={today}
              value={d.certificateFrom}
              onChange={(e) => set({ certificateFrom: e.target.value })}
              help="Without it sales tax is added, until you have the paper."
            />
          ) : null}
          <TextArea
            label="A note for yourselves"
            optional
            rows={2}
            maxLength={1000}
            value={d.note}
            onChange={(e) => set({ note: e.target.value })}
            help="They never see it."
          />
          <Wrong>{wrong.trim()}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy}>
              Add the account
            </Button>
            <ButtonLink look="second" to={paths.shop(shop, "wholesale")}>
              Cancel
            </ButtonLink>
          </Row>
        </Stack>
      </form>
    </Split>
  );
}
