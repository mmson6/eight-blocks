import type { InvoiceNow, OurBusinesses } from "@eightblocks/contracts";
import { Muted, Note, Stack, State, Table, TextLink, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";

const BILL: w.Says<InvoiceNow, [], string> = {
  ...w.BILL,
  on_its_way: () => "Bank transfer on its way",
};
type Contact = { readonly email: string; readonly phone: string | null };

/** Whom one of us calls. A business without a number has an email. */
const Reach = ({ email, phone }: Contact) => (
  <span className="stack" style={{ gap: 2 }}>
    {phone ? <TextLink to={`tel:${phone.replace(/[^\d+]/g, "")}`}>{w.phoneNumber(phone)}</TextLink> : null}
    <TextLink to={`mailto:${email}`}>{email}</TextLink>
  </span>
);

/** One invoice a month from us, for all roasters together. The money is theirs, so a late one is their loss. */
export function UnpaidInvoices({ page }: { readonly page: OurBusinesses }) {
  const stopped = page.unpaid.filter((i) => i.state.is === "late" && i.state.stopsOrders);
  return (
    <Stack gap={[10, 14]} as="section">
      <Title>Invoices of ours that are not paid</Title>
      {stopped.length > 0 ? (
        <Note
          kind="look"
          title={`${w.list(stopped.map((i) => i.company.name))} cannot order until ${stopped.length === 1 ? "it is" : "they are"} paid`}
        >
          <span>
            We have reminded them twice by email. Call before they find out: a card pays it at once, and they
            can order again in the same minute.
          </span>
        </Note>
      ) : null}
      {page.unpaid.length === 0 ? (
        <Muted size={16}>Everything is paid.</Muted>
      ) : (
        <Table
          caption="Invoices of ours that are not paid"
          columns={[
            { name: "Invoice", width: "11%" },
            { name: "Business", width: "20%" },
            { name: "Amount", right: true, width: "12%" },
            { name: "Due", width: "16%" },
            { name: "Whose money", width: "19%" },
            { name: "Reach them" },
          ]}
          rows={page.unpaid.map((i) => {
            const { state } = i;
            const stands = state.is === "due" ? w.day(i.dueOn, page.today) : w.say(BILL, state);
            const more = i.cameBack ? "A bank took the money back" : null;
            const whose = i.shops.map((s) => `${s.name} ${w.usd(s.cents)}`).join(", ");
            return {
              key: i.number,
              cells: [
                i.number,
                i.company.name,
                w.usd(i.cents),
                <span key="due" className="stack" style={{ gap: 2 }}>
                  {state.is === "late" ? (
                    <State tone={state.stopsOrders ? "bad" : "look"}>{stands}</State>
                  ) : (
                    stands
                  )}
                  {more ? <Muted size={14}>{more}</Muted> : null}
                </span>,
                whose,
                <Reach key="reach" {...i.company} />,
              ],
              phone: {
                title: `${i.company.name}, ${i.number}`,
                sub: [stands, more, whose].filter(Boolean).join(". "),
                value: w.usd(i.cents),
                action: <Reach {...i.company} />,
              },
            };
          })}
        />
      )}
    </Stack>
  );
}

export function BusinessTable({ page }: { readonly page: OurBusinesses }) {
  return (
    <Stack gap={[10, 14]} as="section">
      <Title>All businesses</Title>
      {page.businesses.length === 0 ? (
        <Muted size={16}>Nobody has opened a business account yet.</Muted>
      ) : (
        <Table
          caption="All businesses"
          columns={[
            { name: "Business", width: "22%" },
            { name: "Buys from", width: "25%" },
            { name: "30 days", right: true, width: "11%" },
            { name: "Last delivery", width: "17%" },
            { name: "Reach them" },
          ]}
          rows={page.businesses.map((b) => {
            const what = `${w.companyKind(b.kind)} in ${b.city}, since ${w.monthDayYear(b.since)}`;
            const shops = [
              b.shops.length > 0 ? w.list(b.shops) : null,
              b.asked > 0
                ? `${w.count(b.asked, "roaster")} ${b.asked === 1 ? "has" : "have"} to answer`
                : null,
            ]
              .filter(Boolean)
              .join(". ");
            const last = b.lastOutOn ? w.day(b.lastOutOn, page.today) : "None yet";
            return {
              key: b.id,
              cells: [
                <span key="who" className="stack" style={{ gap: 2 }}>
                  {b.name}
                  <Muted size={14}>{what}</Muted>
                </span>,
                shops || "Nobody yet",
                w.whole(b.coffeeCents),
                last,
                <Reach key="reach" {...b} />,
              ],
              phone: {
                title: b.name,
                sub: `${what}. ${shops ? `${shops}. ` : ""}Last delivery: ${last.toLowerCase().startsWith("none") ? "none yet" : last}`,
                value: w.whole(b.coffeeCents),
                action: <Reach {...b} />,
              },
            };
          })}
        />
      )}
    </Stack>
  );
}
