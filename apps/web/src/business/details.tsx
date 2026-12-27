"use client";

import {
  type CompanyPage,
  changeCompany,
  inviteColleague,
  pathOf,
  removeColleague,
  sendCertificate,
} from "@eightblocks/contracts";
import {
  Button,
  Choices,
  Field,
  Grid,
  Halves,
  Line,
  Lines,
  Muted,
  Note,
  Row,
  Select,
  Stack,
  State,
  TextArea,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { Paper, type SentPaper } from "../browser/paper";
import { useCall, Wrong } from "../browser/use-call";
import { asInput, type TypedAddress } from "../checkout/address-fields";
import { useAddress } from "./use-address";

type Details = CompanyPage["details"];
const KINDS = Object.entries(w.COMPANY_KINDS).map(([value, label]) => ({ value, label }));
const GRINDS = Object.entries(w.GRINDS).map(([value, label]) => ({ value, label: w.sentence(label) }));

/** "Business details": where the coffee goes, whether it is resold, who may order, and which roasters know them. */
export function CompanyDetails({ company: c }: { readonly company: CompanyPage }) {
  return (
    <Halves wide={1.3}>
      <DetailsForm company={c} />
      <Stack gap={[36, 44]}>
        {c.details.sellsItOn ? <Certificate company={c} /> : null}
        <People company={c} />
        <Accounts company={c} />
      </Stack>
    </Halves>
  );
}

function DetailsForm({ company: c }: { readonly company: CompanyPage }) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const first = c.details;
  const [d, setD] = useState({
    name: first.name,
    kind: first.kind,
    drinkers: first.drinkers === null || first.drinkers === undefined ? "" : String(first.drinkers),
    sellsItOn: first.sellsItOn,
    deliverNote: first.deliverNote ?? "",
    email: first.email,
    phone: first.phone ?? "",
    grind: first.grind ?? "whole_bean",
  });
  const [isSaved, setSaved] = useState(false);
  const set = (change: Partial<typeof d>) => {
    setD({ ...d, ...change });
    setSaved(false);
    setWrong("");
  };
  const send = (how: { readonly address: TypedAddress; readonly overruled: boolean }) => {
    const people = d.drinkers.trim() === "" ? null : Number(d.drinkers);
    const gaps: Record<string, string> = {};
    if (!d.name.trim()) gaps.company = "What is it called?";
    if (people !== null && !(Number.isInteger(people) && people >= 1 && people <= 5000))
      gaps.drinkers = "A number, please.";
    if (!/^\S+@\S+\.\S+$/.test(d.email.trim())) gaps.email = "An email address, please.";
    if (!a.isWhole(how.address, gaps)) return;
    void run(
      async () => {
        await askApi(changeCompany, {
          params: { company: c.slug },
          body: {
            name: d.name.trim(),
            kind: d.kind,
            drinkers: people,
            sellsItOn: d.sellsItOn,
            address: asInput(how.address, d.name),
            overruled: how.overruled,
            deliverNote: d.deliverNote.trim() || null,
            email: d.email.trim(),
            phone: d.phone.trim() || null,
            grind: d.grind as Details["grind"] & string,
          },
        });
        setSaved(true);
        router.refresh();
      },
      (error) => a.says(error),
    );
  };
  const a = useAddress({ ...first.address, unit: first.address.unit ?? "" }, send);
  const resale = w.resalePaper(a.address.region.toUpperCase(), c.resaleForm);
  return (
    <form
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        send({ address: a.address, overruled: false });
      }}
    >
      <Stack gap={[18, 22]}>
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
            name="kind"
            value={d.kind}
            options={KINDS}
            onChange={(e) => set({ kind: e.target.value as Details["kind"] })}
          />
        </Grid>
        {a.fields}
        <TextArea
          label="Where should it go?"
          optional
          rows={2}
          maxLength={300}
          value={d.deliverNote}
          onChange={(e) => set({ deliverNote: e.target.value })}
          help="A back door, a floor, hours when somebody is there. The roaster reads it."
        />
        <Grid cols={[1, 2]} gap={14}>
          <Field
            label="Email for orders and invoices"
            name="email"
            type="email"
            autoComplete="email"
            value={d.email}
            wrong={a.missing.email}
            onChange={(e) => set({ email: e.target.value })}
          />
          <Field
            label="Phone"
            optional
            type="tel"
            autoComplete="tel"
            maxLength={30}
            value={d.phone}
            onChange={(e) => set({ phone: e.target.value })}
          />
        </Grid>
        <Grid cols={[1, 2]} gap={14}>
          <Select
            label="Grind"
            value={d.grind}
            options={GRINDS}
            onChange={(e) => set({ grind: e.target.value as typeof d.grind })}
          />
          {d.kind === "office" ? (
            <Field
              label="How many people drink coffee"
              name="drinkers"
              optional
              inputMode="numeric"
              maxLength={4}
              value={d.drinkers}
              wrong={a.missing.drinkers}
              onChange={(e) => set({ drinkers: e.target.value })}
            />
          ) : null}
        </Grid>
        <Choices
          name="resell"
          legend="Do you resell the coffee?"
          value={d.sellsItOn ? "yes" : "no"}
          onChange={(v) => set({ sellsItOn: v === "yes" })}
          options={[
            { value: "no", title: "No, we drink it", detail: "Sales tax is added, as in any shop" },
            {
              value: "yes",
              title: "Yes, by the bag or cup",
              detail: `No sales tax, once a roaster has your ${resale}`,
            },
          ]}
        />
        <Wrong>{wrong.trim()}</Wrong>
        <Row gap={14} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          {isSaved ? (
            <span role="status">
              <State tone="good">Saved</State>
            </span>
          ) : null}
        </Row>
      </Stack>
    </form>
  );
}

type AtRoaster = CompanyPage["accounts"][number]["certificate"];
type CertificateState = AtRoaster["state"];
function certificateSays({ until, state }: AtRoaster): string {
  if (state === "waits" || !until) return "Has to look at it";
  const day = w.monthDayYear(until);
  return {
    counts: `Counts until ${day}`,
    ends_soon: `Runs out on ${day}. Send a new one before, or sales tax is added from then on`,
    ran_out: `Ran out on ${day}. Sales tax is added until there is a new one`,
  }[state];
}

function Certificate({ company: c }: { readonly company: CompanyPage }) {
  const router = useRouter();
  const [paper, setPaper] = useState<SentPaper | null>(null);
  const open = c.accounts.filter((x) => x.status === "open" || x.status === "asked");
  const some = (...states: readonly CertificateState[]) =>
    open.some((x) => states.includes(x.certificate.state));
  /** Nobody has one, not on paper either. */
  const none = c.certificate === null && !some("counts", "ends_soon", "ran_out");
  return (
    <Stack gap={12} as="section">
      <Title>Resale certificate</Title>
      <Muted as="p">
        {none
          ? `Your ${w.resalePaper(c.details.address.region, c.resaleForm)}. Each roaster looks at it once. From then on you pay no sales tax there.`
          : some("ends_soon", "ran_out")
            ? "It counts for three years. Send the next one, and each roaster looks at it once."
            : some("waits")
              ? "Sent. A roaster looks at it before the tax falls away."
              : "Every roaster of yours has it. It counts for three years."}
      </Muted>
      {none && open.length > 0 ? (
        <Note kind="look" title="Until then sales tax is added" live={false} />
      ) : null}
      {open.length > 0 && !none ? (
        <Lines label="Who has it" className="rows--lined">
          {open.map((x) => (
            <Line key={x.shop.id} title={x.shop.name} sub={certificateSays(x.certificate)} />
          ))}
        </Lines>
      ) : null}
      <Paper
        to={pathOf(sendCertificate, { params: { company: c.slug } })}
        label={none ? "Send it" : "Send a new one"}
        note="A photo or a PDF. Only your roasters see it."
        paper={paper}
        onChange={(p) => {
          setPaper(p);
          router.refresh();
        }}
      />
    </Stack>
  );
}

function People({ company: c }: { readonly company: CompanyPage }) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const invite = (event: FormEvent) => {
    event.preventDefault();
    const to = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) return setWrong("An email address, please.");
    void run(async () => {
      await askApi(inviteColleague, { params: { company: c.slug }, body: { email: to } });
      setEmail("");
      setSentTo(to);
      router.refresh();
    });
  };
  const remove = (id: string, what: "person" | "invitation") =>
    void run(async () => {
      await askApi(removeColleague, { params: { company: c.slug, id }, query: { what } });
      setSentTo("");
      router.refresh();
    });
  return (
    <Stack gap={12} as="section">
      <Title>Who may order</Title>
      <Lines label="Who may order" className="rows--lined">
        {c.people.map((p) => (
          <Line key={p.id} title={p.isYou ? "You" : (p.name ?? p.email)} sub={p.email}>
            {c.people.length > 1 && !p.isYou ? (
              <Button
                look="second"
                small
                busy={busy}
                onClick={() => remove(p.id, "person")}
                aria-label={`Remove ${p.name ?? p.email}`}
              >
                Remove
              </Button>
            ) : null}
          </Line>
        ))}
        {c.invitations.map((i) => (
          <Line key={i.id} title={i.email} sub="Has an email from us, and has not opened it yet">
            <Button
              look="second"
              small
              busy={busy}
              onClick={() => remove(i.id, "invitation")}
              aria-label={`Take back the invitation of ${i.email}`}
            >
              Take back
            </Button>
          </Line>
        ))}
      </Lines>
      <form noValidate onSubmit={invite}>
        <Row gap={10} align="end" wrap>
          <Field
            label="Email of a colleague"
            type="email"
            value={email}
            className="grow"
            onChange={(e) => {
              setEmail(e.target.value);
              setWrong("");
            }}
          />
          <Button look="second" type="submit" busy={busy}>
            Invite
          </Button>
        </Row>
      </form>
      {sentTo ? (
        <span role="status">
          <Muted size={15}>We wrote to {sentTo}.</Muted>
        </span>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}

const ACCOUNT: Readonly<Record<string, string>> = {
  asked: "Has not answered yet",
  declined: "Said no",
  closed: "Closed",
};
function Accounts({ company: c }: { readonly company: CompanyPage }) {
  if (c.accounts.length === 0) return null;
  return (
    <Stack gap={12} as="section">
      <Title>Your roasters</Title>
      <Lines label="Your roasters" className="rows--lined">
        {c.accounts.map((x) => (
          <Line
            key={x.shop.id}
            title={x.shop.name}
            sub={
              ACCOUNT[x.status] ??
              (x.pays === "here"
                ? "On our invoice, once a month"
                : `You pay them, ${w.howTheyPay(x.pays, x.payDays).toLowerCase()}`)
            }
          />
        ))}
      </Lines>
    </Stack>
  );
}
