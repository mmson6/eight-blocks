import type { Order, ProblemPage } from "@eightblocks/contracts";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { toCard, zoneOf } from "../orders/words";

export type Wants = "new_bag" | "refund";
interface WantsLine {
  readonly value: Wants;
  readonly title: string;
  readonly sub: string;
}

export const newBags = (n: number): string => (n === 1 ? "a new bag" : `${w.numberWord(n)} new bags`);

/** What we can do about it, with the day and the amount. */
export function wantsLines(o: Order, page: ProblemPage, bags: number): readonly WantsLine[] {
  const back = page.refunds[bags - 1] ?? page.refunds.at(-1) ?? 0;
  const { newBag } = page;
  return [
    ...(newBag
      ? [
          {
            value: "new_bag" as const,
            title: bags === 1 ? "Send it again" : `Send ${w.numberWord(bags)} again`,
            sub:
              o.get === "pickup"
                ? `Roasts ${w.day(newBag.roastOn, o.today)}, pick up from ${w.day(w.dayAt(newBag.pickupFrom, zoneOf(o)), o.today)}`
                : `Roasts ${w.day(newBag.roastOn, o.today)}${newBag.arrives ? `, arrives ${w.days(newBag.arrives.from, newBag.arrives.until)}` : ""}`,
          },
        ]
      : []),
    ...(back > 0
      ? [
          {
            value: "refund" as const,
            title: `Refund ${w.usd(back)}`,
            sub: `${w.sentence(toCard(o.payment.card))}, 5 to 10 days`,
          },
        ]
      : []),
  ];
}
/** What is chosen, or the first one if that is not there. */
export const wantsNow = (lines: readonly WantsLine[], chosen: Wants | null): Wants | null =>
  lines.find((l) => l.value === chosen)?.value ?? lines[0]?.value ?? null;

export function WantsRows({
  lines,
  value,
  onChange,
}: {
  readonly lines: readonly WantsLine[];
  readonly value: Wants | null;
  readonly onChange: (value: Wants) => void;
}) {
  return (
    <Rows>
      {lines.map((l) => (
        <Row
          key={l.value}
          title={l.title}
          sub={l.sub}
          on={value === l.value}
          onPress={() => {
            feel.tick();
            onChange(l.value);
          }}
        />
      ))}
    </Rows>
  );
}

/** A person reads it first when it is over the limit of our rule. Said before "Send", not after. */
export const PersonFirst = ({ page, order: o }: { readonly page: ProblemPage; readonly order: Order }) =>
  page.personAnswersBy ? (
    <T k="small" tone="soft">
      {`A person reads this one first and answers by ${w.dayAndTime(page.personAnswersBy, zoneOf(o), o.today)}.`}
    </T>
  ) : null;
