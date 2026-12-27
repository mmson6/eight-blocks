import type { BusinessBillPage } from "@eightblocks/contracts";
import { Muted, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";

type Bill = Pick<
  BusinessBillPage,
  | "number"
  | "month"
  | "status"
  | "issuedOn"
  | "dueOn"
  | "items"
  | "credits"
  | "coffeeCents"
  | "taxCents"
  | "totalCents"
  | "paidAt"
  | "paidWith"
  | "howToPay"
  | "timeZone"
>;
type Address = BusinessBillPage["company"]["address"];

export const addressLines = (a: Address): string[] => [
  [a.street, a.unit].filter(Boolean).join(", "),
  `${a.city}, ${a.region} ${a.postalCode}`,
];

/** An invoice on paper, or as a PDF: who sold what to whom, the tax, and until when it is due. */
export function InvoicePaper({
  bill: b,
  from,
  to,
}: {
  readonly bill: Bill;
  readonly from: {
    readonly name: string;
    readonly lines: readonly (string | null)[];
    readonly note: string | null;
  };
  readonly to: { readonly name: string; readonly address: Address };
}) {
  const several = new Set(b.items.map((i) => i.shop)).size > 1;
  return (
    <Stack gap={32} className="invoice-paper">
      <div className="invoice-paper__head">
        <Stack gap={2}>
          <Text as="p" strong size={22}>
            {from.name}
          </Text>
          {from.lines.filter(Boolean).map((l) => (
            <Muted key={l} as="p">
              {l}
            </Muted>
          ))}
          {from.note ? <Muted as="p">{from.note}</Muted> : null}
        </Stack>
        <Stack gap={2} className="t--right">
          <h1 className="t t--strong" style={{ fontSize: 22 }}>
            Invoice {b.number}
          </h1>
          <Muted as="p">{b.issuedOn ? w.monthDayYear(b.issuedOn) : w.billName(b)}</Muted>
          <Muted as="p">
            {b.paidAt
              ? `Paid ${w.monthDayYear(w.dayAt(b.paidAt, b.timeZone))}${b.paidWith ? ` ${w.PAID_WITH[b.paidWith]}` : ""}`
              : `Due ${w.monthDayYear(b.dueOn)}`}
          </Muted>
        </Stack>
      </div>
      <Stack gap={2}>
        <Muted size={14}>To</Muted>
        <Text as="p" strong>
          {to.name}
        </Text>
        {addressLines(to.address).map((l) => (
          <Muted key={l} as="p">
            {l}
          </Muted>
        ))}
      </Stack>
      <table className="table">
        <caption className="sr-only">What is on it</caption>
        <thead>
          <tr>
            <th scope="col">Delivered</th>
            <th scope="col">Coffee</th>
            <th scope="col" className="right">
              5 lb bags
            </th>
            <th scope="col" className="right">
              Each
            </th>
            <th scope="col" className="right">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {b.items.flatMap((i) =>
            i.lines.map((l, n) => (
              <tr key={`${i.order} ${l.rowId}`}>
                <td>{n === 0 && i.outAt ? w.monthDay(w.dayAt(i.outAt, b.timeZone)) : ""}</td>
                <td>
                  {l.name}
                  {several ? `, ${i.shop}` : ""}
                </td>
                <td className="right num">{l.bags}</td>
                <td className="right num">{w.usd(l.priceCents)}</td>
                <td className="right num">{w.usd(l.bags * l.priceCents)}</td>
              </tr>
            )),
          )}
          {b.credits.map((c) => (
            <tr key={`${c.order} ${c.because} ${c.coffeeCents}`}>
              <td />
              <td colSpan={3}>
                Taken off {c.order}: {c.because}
              </td>
              <td className="right num">−{w.usd(c.coffeeCents)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4}>Sales tax</td>
            <td className="right num">{w.usd(b.taxCents)}</td>
          </tr>
          <tr>
            <td colSpan={4}>
              <strong>Total</strong>
            </td>
            <td className="right num">
              <strong>{w.usd(b.totalCents)}</strong>
            </td>
          </tr>
        </tfoot>
      </table>
      {b.taxCents === 0 ? <Muted as="p">Sold for resale, so without sales tax.</Muted> : null}
      {b.howToPay && !b.paidAt ? (
        <Stack gap={2}>
          <Muted size={14}>How to pay</Muted>
          <Text as="p">{b.howToPay}</Text>
        </Stack>
      ) : null}
    </Stack>
  );
}
