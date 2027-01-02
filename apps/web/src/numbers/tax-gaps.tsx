"use client";

import { type OwnPlace, soldNothing } from "@eightblocks/contracts";
import { Button, ButtonLink, Note, Row } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** Days for which nobody told us what one of their own places sold. We never guess (Web 17.5). */
export function TaxGaps({
  shop,
  place,
  days,
  week,
  mayChange,
}: {
  readonly shop: string;
  readonly place: OwnPlace;
  readonly days: readonly string[];
  /** The week of the first one, to type it. */
  readonly week: string;
  readonly mayChange: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const some = days.slice(0, 6).map((d) => w.monthDay(d));
  const names = days.length > 6 ? `${some.join(", ")} and ${days.length - 6} more` : w.list(some);
  return (
    <Note
      kind="look"
      title={`${w.sentence(w.numberWord(days.length))} ${place} ${days.length === 1 ? "day has" : "days have"} no number: ${names}`}
    >
      <span>
        Type {days.length === 1 ? "it" : "them"}, or tell us{" "}
        {place === "counter" ? "you were closed" : "nothing was sold"}. We never guess, so until then this
        sheet is not finished.
      </span>
      {mayChange ? (
        <Row gap={10} wrap>
          <ButtonLink look="second" small to={paths.shop(shop, "review/week", { week })}>
            {days.length === 1 ? "Type it" : "Type them"}
          </ButtonLink>
          <Button
            look="second"
            small
            busy={busy}
            onClick={() =>
              void run(async () => {
                await askApi(soldNothing, { params: { shop }, body: { place, days: [...days] } });
                router.refresh();
              })
            }
          >
            {place === "counter" ? "We were closed" : "We sold nothing"}
          </Button>
        </Row>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Note>
  );
}
