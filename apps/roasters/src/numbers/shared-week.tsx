import { getSharedWeek } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { Pane } from "../kit/pane";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { Review, Steps } from "./week";

/**
 * The last review for somebody on the team whom the owner lets see it: as it was written, and without a way to the numbers behind it. The page
 * of the owner is another one (6.2).
 */
export function SharedWeekPage() {
  const { shop, work } = useShop();
  const of = useAsk(getSharedWeek, { params: { shop } }, { keep: true, fresh: 60, when: work.seesReview });
  const page = of.data?.page ?? null;
  return (
    <Pane
      title={page ? undefined : "The Monday review"}
      home={paths.shop}
      onRefresh={() => of.refetch()}
      head={
        page ? (
          <T k="body" tone="soft" style={{ minHeight: 44, textAlignVertical: "center" }}>
            {w.daysInFull(page.from, page.until)}
          </T>
        ) : undefined
      }
    >
      <Loaded of={of} needs="The review">
        {(answer) =>
          answer.page ? (
            <>
              <Review page={answer.page} steps={<Steps page={answer.page} week={null} />} />
              {answer.prepared ? (
                <T k="small" tone="soft">
                  {`As it stood on ${w.when(answer.prepared, work.today)}.`}
                </T>
              ) : null}
            </>
          ) : (
            <T k="body" tone="soft">
              It comes every Monday morning, when all numbers are in.
            </T>
          )
        }
      </Loaded>
    </Pane>
  );
}
