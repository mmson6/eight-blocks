import type { Order } from "@eightblocks/contracts";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { toCard } from "../orders/words";
import { paths } from "../paths";
import { TooLate } from "./cannot";
import { useLookAt } from "./look-at";
import { useReport } from "./use-report";

export const OFFS = ["too_sour", "too_bitter", "too_light", "too_dark", "tasted_old"] as const;
export type Off = (typeof OFFS)[number];
const isOff = (word: string | undefined): word is Off => OFFS.some((o) => o === word);

/** "Not your taste?" (App 5.36). A tip comes first, and it never costs the refund. */
export function Taste({
  order: o,
  item,
  after,
}: {
  readonly order: Order;
  readonly item: Order["items"][number];
  /** They tried the tip already. */
  readonly after?: string | undefined;
}) {
  const triedFor = isOff(after) ? after : null;
  const look = useLookAt(o, "not_my_taste", item.id);
  const [off, setOff] = useState<Off | null>(triedFor);
  const { busy, wrong, send, say } = useReport(o);
  const page = look.data;
  if (page && !page.possible) return <TooLate order={o} until={page.until} />;
  const back = w.usd(page?.refunds[0] ?? 0);
  const used = page?.tasteRefundOn ?? null;
  const press = () => {
    if (!off) {
      feel.no();
      return say("Please say what was off. One tap is enough.");
    }
    void send({
      kind: "not_my_taste",
      item: item.id,
      wants: "refund",
      answers: { off, ...(triedFor ? { tip: "tried" } : {}) },
    });
  };
  return (
    <Page
      title="Not your taste?"
      sub={`${w.shortCoffee(item.name)}, ${o.number}`}
      home={paths.problem(o.number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={press} busy={busy} off={!page}>
            {used ? "Send" : triedFor ? `Refund ${back}` : "Go on"}
          </Button>
          {triedFor || used ? null : (
            <T k="note" tone="soft" center>
              If a tip can save this bag, you see it first. It does not cost you your refund.
            </T>
          )}
        </>
      }
    >
      <T k="body" tone="soft">
        {used
          ? `We pay a bag back for taste once for every customer, and we did that on ${w.day(used, o.today)}. Tell us anyway: it helps the next roast, and us to suggest better ones.`
          : "It happens. Once for every customer, we pay a bag back from our own money. The roaster is not charged, and you keep the coffee."}
      </T>
      <Rows
        title="What was off?"
        note="We use it to suggest better ones. The roaster sees how many people said so, never who."
      >
        {OFFS.map((value) => (
          <Row
            key={value}
            title={w.OFF_WORDS[value]}
            on={off === value}
            onPress={() => {
              feel.tick();
              setOff(value);
              say(null);
            }}
          />
        ))}
      </Rows>
      {used || !page ? null : (
        <Rows>
          <Row title="One bag" sub={`Back ${toCard(o.payment.card)}`} end={back} />
        </Rows>
      )}
    </Page>
  );
}
