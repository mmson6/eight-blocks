"use client";

import { wholesaleNotOut, wholesaleWentOut } from "@eightblocks/contracts";
import { UNDO_OUT_MINUTES } from "@eightblocks/core/live";
import { Button, Field, Row, Sheet, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

const WORDS = w.WENT_OUT;

const WHY_NOT: Readonly<Record<string, string>> = {
  not_roasted: "Its roast is still to come.",
  batch_stopped: "Its roast was stopped, so it stays here.",
};

/** Bags for a business leave the shop. From then on they stand on its invoice. */
export function WentOut({
  shop,
  order: o,
  look = "second",
}: {
  readonly shop: string;
  readonly order: {
    readonly number: string;
    readonly company: string;
    readonly getsThere: keyof typeof WORDS;
  };
  readonly look?: "main" | "second";
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [open, setOpen] = useState(false);
  const [tracking, setTracking] = useState("");
  const send = () =>
    void run(
      async () => {
        await askApi(wholesaleWentOut, {
          params: { shop },
          body: { numbers: [o.number], tracking: tracking.trim() || null },
        });
        setOpen(false);
        router.push(paths.shop(shop, `wholesale/orders/${o.number}`));
        router.refresh();
      },
      (error) =>
        error.code === "too_late"
          ? (WHY_NOT[(error.details as { why?: string }).why ?? ""] ??
            "This order has changed. Load the page again.")
          : null,
    );
  const press = () => (o.getsThere === "shipping" ? setOpen(true) : send());
  return (
    <>
      <Button
        look={look}
        small={look === "second"}
        busy={busy && !open}
        onClick={press}
        aria-label={`${WORDS[o.getsThere]}: ${o.company}`}
      >
        {WORDS[o.getsThere]}
      </Button>
      {open ? null : <Wrong>{wrong}</Wrong>}
      {open ? (
        <Sheet title={`Shipped to ${o.company}`} onClose={() => setOpen(false)} width={460}>
          <form
            noValidate
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              send();
            }}
          >
            <Stack gap={16}>
              <Field
                label="USPS tracking number"
                optional
                maxLength={60}
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                help="It stands in the email to them."
              />
              <Wrong>{wrong}</Wrong>
              <Row gap={10} wrap>
                <Button type="submit" busy={busy}>
                  It is shipped
                </Button>
                <Button look="second" onClick={() => setOpen(false)}>
                  Not yet
                </Button>
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}

/** Ten minutes, and nobody has heard of it. */
export function TakeBack({ shop, number }: { readonly shop: string; readonly number: string }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={6}>
      <div>
        <Button
          look="second"
          small
          busy={busy}
          onClick={() =>
            void run(
              async () => {
                await askApi(wholesaleNotOut, { params: { shop, number } });
                router.refresh();
              },
              (error) =>
                error.code !== "too_late"
                  ? null
                  : error.details.why === "is_paid"
                    ? "They are paying the invoice with it right now, so it has to stay on it."
                    : error.details.why === "taken_off"
                      ? "Something came off its invoice already, so it has to stay on it."
                      : `${w.sentence(w.minutesLong(UNDO_OUT_MINUTES))} are over, and they have an email about it.`,
            )
          }
        >
          Take it back
        </Button>
      </div>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
