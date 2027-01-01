"use client";

import { attachReceipt, pathOf, receiptIsNoCost, sendReceipt } from "@eightblocks/contracts";
import { KEEP_RECEIPTS_YEARS, LARGEST_FILE_MB } from "@eightblocks/core/live";
import { Button, ButtonLink, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { Paper } from "../browser/paper";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** A photo of a receipt goes up, a computer reads it, and the next page asks (Web 17.3). */
export function SendReceipt({ shop, cost }: { readonly shop: string; readonly cost?: string | undefined }) {
  const router = useRouter();
  return (
    <Paper
      main
      to={pathOf(sendReceipt, { params: { shop } })}
      label="Take or choose a photo"
      busy="Reading it, a few seconds…"
      note={`JPG, PNG or PDF, up to ${LARGEST_FILE_MB} MB. We keep it for ${w.numberWord(KEEP_RECEIPTS_YEARS)} years, for the tax office.`}
      paper={null}
      onChange={(paper) => {
        if (paper) router.push(paths.shop(shop, `costs/receipts/${paper.id}`, { cost }));
      }}
    />
  );
}

/** "Yes, attach it", "No, it is a new one", or no cost at all. */
export function ReceiptAnswers({
  shop,
  id,
  match,
  green,
  month,
}: {
  readonly shop: string;
  readonly id: string;
  /** The payment it seems to belong to. */
  readonly match: string | null;
  /** It is an invoice for green coffee. */
  readonly green: boolean;
  readonly month: string;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const after = () => {
    router.push(paths.shop(shop, "costs", { month }));
    router.refresh();
  };
  return (
    <Stack gap={12}>
      <Row gap={10} wrap>
        {match ? (
          <Button
            busy={busy}
            onClick={() =>
              void run(async () => {
                await askApi(attachReceipt, { params: { shop, id }, body: { costId: match } });
                after();
              })
            }
          >
            Yes, attach it
          </Button>
        ) : null}
        {green ? (
          <ButtonLink
            look={match ? "second" : "main"}
            full="phone"
            to={paths.shop(shop, "ahead/green/arrived", { receipt: id })}
          >
            The green arrived
          </ButtonLink>
        ) : null}
        <ButtonLink
          look={match || green ? "second" : "main"}
          full="phone"
          to={paths.shop(shop, "costs/add", { receipt: id })}
        >
          {match ? "No, it is a new one" : "Add it to the costs"}
        </ButtonLink>
        <Button
          look="quiet"
          full="phone"
          busy={busy}
          onClick={() =>
            void run(async () => {
              await askApi(receiptIsNoCost, { params: { shop, id } });
              after();
            })
          }
        >
          It is no cost of the shop
        </Button>
      </Row>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
