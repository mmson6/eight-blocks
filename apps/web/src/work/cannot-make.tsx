"use client";

import { cannotMake, type ShopOrder } from "@eightblocks/contracts";
import { Button, Facts, Muted, Select, Sheet, Stack, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { SHOP_REASONS, type ShopReason } from "./line-words";

/** "I cannot make this order": the shop says why, and the customer picks what happens now (Web 7.9). */
export function CannotMake({
  shop,
  timeZone,
  order: o,
}: {
  readonly shop: string;
  readonly timeZone: string;
  readonly order: ShopOrder;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ShopReason>("green_late");
  const [note, setNote] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const first = w.firstName(o.name);
  const send = () => {
    if (reason === "other" && note.trim().length < 3) return setWrong(`Tell ${first} why, in a few words.`);
    void run(async () => {
      await askApi(cannotMake, {
        params: { shop, number: o.number },
        body: { reason, note: note.trim() || null },
      });
      setOpen(false);
      router.refresh();
    });
  };
  return (
    <>
      <Button look="danger" small full onClick={() => setOpen(true)}>
        I cannot make this order
      </Button>
      {open ? (
        <Sheet title={`What should we tell ${first}?`} onClose={() => setOpen(false)}>
          <Select
            label={`Why? ${first} reads this`}
            value={reason}
            onChange={(e) => setReason(e.target.value as ShopReason)}
            options={SHOP_REASONS.map((r) => ({ ...r }))}
          />
          <TextArea
            label="In your words"
            optional={reason !== "other"}
            rows={2}
            maxLength={280}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Stack gap={8}>
            <strong>Then {first} picks</strong>
            <Facts
              sentences
              rows={[
                o.next && [
                  "The next roast",
                  `${w.day(o.next.on, o.today)}${o.get === "pickup" ? `, pickup from ${w.day(w.dayAt(o.next.pickupFrom, timeZone), o.today)}` : ""}`,
                ],
                ["Another coffee of yours", "If it costs more, we pay the difference"],
                [
                  "The money",
                  o.replaces
                    ? "For the first bag"
                    : o.items.some((i) => i.roastedOn !== null)
                      ? "For what you cannot make. The rest still comes"
                      : `${w.usd(o.totalCents)} goes back`,
                ],
              ]}
            />
            <Muted size={14}>
              Without an answer the money goes back. It counts toward your cancellation rate.
            </Muted>
          </Stack>
          <Wrong>{wrong}</Wrong>
          <Button full busy={busy} onClick={send}>
            Send to {first}
          </Button>
        </Sheet>
      ) : null}
    </>
  );
}
