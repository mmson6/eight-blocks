"use client";

import { soldNothing } from "@eightblocks/contracts";
import { Button, ButtonLink, Note, Row } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** Days on which the shop was open and nobody told us a number. We never guess (Web 17.5). */
export function TaxGaps({
  shop,
  days,
  week,
  mayChange,
}: {
  readonly shop: string;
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
      title={`${w.sentence(w.numberWord(days.length))} counter ${days.length === 1 ? "day has" : "days have"} no number: ${names}`}
    >
      <span>
        Type {days.length === 1 ? "it" : "them"}, or tell us you were closed. We never guess, so until then
        this sheet is not finished.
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
                await askApi(soldNothing, { params: { shop }, body: { place: "counter", days: [...days] } });
                router.refresh();
              })
            }
          >
            We were closed
          </Button>
        </Row>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Note>
  );
}
