"use client";

import { type OurMoneyPage, settleBooks } from "@eightblocks/contracts";
import { Button, Check, Line, Lines, Note, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { AskWhy } from "../ask-why";

type Day = OurMoneyPage["books"]["open"][number];

const WHAT: Readonly<Record<string, string>> = {
  payment: "A payment",
  refund: "A refund",
  refund_came_back: "A refund that came back",
  transfer: "A payout to a shop",
  dispute: "A dispute at a bank",
};
const says = (cents: number | null): string => (cents === null ? "nothing" : w.usd(cents));

/** Our books against the list of Stripe (docs/JOBS_AND_MESSAGES.md, part 2). */
export function BooksDiffer({ page: p, mayAll }: { readonly page: OurMoneyPage; readonly mayAll: boolean }) {
  const [open, setOpen] = useState<Day | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const { books } = p;
  return (
    <Stack gap={14}>
      <div role="status">{told ? <Note title={told} live={false} /> : null}</div>
      {books.open.length === 0 ? (
        books.lastDay === null || books.checkedAt === null ? null : (
          <Note live={false} title="Books balance">
            <span>
              Every entry sums to zero, and every line of Stripe is in our books until{" "}
              {w.day(books.lastDay, p.today)}. Last checked{" "}
              {w.latelyInText(books.checkedAt, p.timeZone, p.today)}.
            </span>
          </Note>
        )
      ) : (
        <Note kind="bad" live={false} title="Our books and Stripe differ, so no payout leaves">
          <Stack gap={12}>
            {books.open.map((d) => (
              <Stack key={d.day} gap={8}>
                <Text strong size={15}>
                  {w.day(d.day, p.today)}
                </Text>
                <Lines label={`Differences of ${w.day(d.day, p.today)}`}>
                  {d.differences.map((x) => (
                    <Line
                      key={`${x.what} ${x.ref}`}
                      title={`${WHAT[x.what] ?? w.sentence(x.what)}: Stripe says ${says(x.theirsCents)}, we say ${says(x.oursCents)}`}
                      sub={x.ref}
                    />
                  ))}
                </Lines>
                {mayAll ? (
                  <div>
                    <Button
                      look="second"
                      small
                      aria-label={`Explain it, ${w.day(d.day, p.today)}`}
                      onClick={() => setOpen(d)}
                    >
                      Explain it
                    </Button>
                  </div>
                ) : null}
              </Stack>
            ))}
          </Stack>
        </Note>
      )}
      {open ? (
        <Explain
          day={open}
          today={p.today}
          onClose={() => setOpen(null)}
          onDone={(goOn) =>
            setTold(goOn ? "Explained. Payouts go on." : "Explained. Payouts stay off until every day is.")
          }
        />
      ) : null}
    </Stack>
  );
}

function Explain({
  day: d,
  today,
  onClose,
  onDone,
}: {
  readonly day: Day;
  readonly today: string;
  readonly onClose: () => void;
  readonly onDone: (payoutsGoOn: boolean) => void;
}) {
  const router = useRouter();
  const [book, setBook] = useState(false);
  const missing = Math.abs(d.missingCents);
  return (
    <AskWhy
      title={`Explain ${w.day(d.day, today)}`}
      text="Look at Stripe for each line first. When every day is explained, the payouts go on by themselves."
      label="What was it?"
      help="One line, for the accountant and for the log."
      button="It is explained"
      onClose={onClose}
      send={async (note) => {
        const { payoutsGoOn } = await askApi(settleBooks, { params: { day: d.day }, body: { note, book } });
        onDone(payoutsGoOn);
        router.refresh();
      }}
      says={(error) => (error.code === "changed_meanwhile" ? "Somebody has explained it already." : null)}
    >
      {missing === 0 ? null : (
        <Check
          checked={book}
          onChange={(e) => setBook(e.target.checked)}
          sub="Only if nothing else will put it right, for example when somebody gave money back at Stripe by hand."
        >
          Book {w.usd(missing)} as our own {d.missingCents < 0 ? "cost" : "gain"}
        </Check>
      )}
    </AskWhy>
  );
}
