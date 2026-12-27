"use client";

import { type AnswerOf, type listReaders, shareNumbers } from "@eightblocks/contracts";
import { Button, Icon, Line, Lines, Sheet, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Reader = AnswerOf<typeof listReaders>["people"][number];
const ROLE = { owner: "Owner", manager: "Manager", accountant: "Accountant", staff: "Staff" } as const;

/** "Send to Joel": an email with a link to somebody who may read it anyway. It holds no amount. */
export function Share({
  shop,
  what,
  of,
  people,
  open: first = false,
}: {
  readonly shop: string;
  readonly what: "week" | "month" | "year";
  /** Which week, month or year. */
  readonly of: string;
  readonly people: readonly Reader[];
  /** The button in an email leads here. */
  readonly open?: boolean;
}) {
  const [open, setOpen] = useState(first && people.length > 0);
  const [sent, setSent] = useState<string | null>(null);
  const { busy, wrong, run } = useCall();
  if (people.length === 0) return null;
  const [one] = people;
  const accountant = people.find((p) => p.role === "accountant");
  const send = (p: Reader) =>
    run(async (key) => {
      await askApi(shareNumbers, { params: { shop }, body: { what, key: of, to: p.id } }, { key });
      setSent(w.firstName(p.name));
      setOpen(false);
    });
  if (sent) {
    return (
      <Text role="status" strong size={15}>
        Sent to {sent}
      </Text>
    );
  }
  return (
    <>
      <Button
        look="second"
        small
        busy={busy && !open}
        onClick={() => (people.length === 1 && one ? void send(one) : setOpen(true))}
      >
        <Icon name="mail" size={18} />
        {people.length === 1 && one
          ? `Send to ${w.firstName(one.name)}`
          : what !== "week" && accountant
            ? "Send to your accountant"
            : "Send it"}
      </Button>
      {open ? (
        <Sheet title="Send it to" onClose={() => setOpen(false)} width={480}>
          <Text tone="muted" size={15}>
            They get an email with a link. The numbers stay here, for people who may see them.
          </Text>
          <Lines label="People">
            {[...people]
              .sort((a, b) => Number(b.role === "accountant") - Number(a.role === "accountant"))
              .map((p) => (
                <Line key={p.id} title={p.name} sub={ROLE[p.role]}>
                  <Button look="second" small busy={busy} onClick={() => void send(p)}>
                    Send
                    <span className="sr-only"> to {p.name}</span>
                  </Button>
                </Line>
              ))}
          </Lines>
          <Wrong>{wrong}</Wrong>
        </Sheet>
      ) : null}
      {wrong && !open ? <Wrong>{wrong}</Wrong> : null}
    </>
  );
}
