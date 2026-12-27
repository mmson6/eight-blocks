"use client";

import { type CountPage, countGreen } from "@eightblocks/contracts";
import { Button, ButtonLink, Field, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { poundsOf } from "./typed";

const difference = (counted: number, books: number): string => {
  const gap = Math.round(counted - books);
  return gap === 0 ? "Same" : `${gap > 0 ? "+" : "−"}${Math.abs(gap)} lb`;
};

/** What is really on the shelf (Web 16.7). Whoever sees no numbers sees names and fields only. */
export function CountForm({
  shop,
  lots,
  back,
}: {
  readonly shop: string;
  readonly lots: CountPage["lots"];
  readonly back: string;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [tried, setTried] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const seesBooks = lots.some((l) => l.booksLb !== null);
  const counts = lots.flatMap((l) => {
    const pounds = poundsOf(typed[l.id] ?? "");
    return pounds === null ? [] : [{ lotId: l.id, pounds }];
  });
  const odd = lots.filter((l) => (typed[l.id] ?? "").trim() !== "" && poundsOf(typed[l.id] ?? "") === null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (odd.length > 0) return;
        if (counts.length === 0) {
          setWrong("Type at least one weight.");
          return;
        }
        void run(async () => {
          await askApi(countGreen, { params: { shop }, body: { counts } });
          router.push(back);
          router.refresh();
        });
      }}
    >
      <Stack gap={24}>
        <div className="shelf-count">
          <div className="shelf-count__head" aria-hidden="true">
            <span>Green</span>
            <span>You counted</span>
            {seesBooks ? <span>Difference</span> : null}
          </div>
          <ul>
            {lots.map((l) => {
              const text = typed[l.id] ?? "";
              const pounds = poundsOf(text);
              const isWrong = tried && text.trim() !== "" && pounds === null;
              return (
                <li key={l.id}>
                  <span className="shelf-count__name">
                    <strong>{l.name}</strong>
                    <small>
                      {[
                        seesBooks
                          ? l.booksLb === null
                            ? "The books do not know"
                            : `The books say ${l.booksLb} lb`
                          : "",
                        l.countedOn ? `last count ${w.monthDay(l.countedOn)}` : "never counted",
                      ]
                        .filter(Boolean)
                        .join(", ")
                        .replace(/^./, (c) => c.toUpperCase())}
                    </small>
                  </span>
                  <Field
                    hideLabel
                    label={`${l.name}, counted, in pounds`}
                    inputMode="decimal"
                    beside="lb"
                    value={text}
                    aria-invalid={isWrong || undefined}
                    onChange={(e) => setTyped({ ...typed, [l.id]: e.target.value })}
                  />
                  {seesBooks ? (
                    <span className="shelf-count__gap num" aria-live="polite">
                      {isWrong
                        ? "Type a weight"
                        : pounds === null || l.booksLb === null
                          ? ""
                          : difference(pounds, l.booksLb)}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
        <Wrong>{wrong || (tried && odd.length > 0 ? "Type weights in pounds, like 92.5." : "")}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save the count
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
        </Row>
      </Stack>
    </form>
  );
}
