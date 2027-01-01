"use client";

import {
  type BusinessBillPage,
  getBusinessBill,
  payBusinessBill,
  saidBillSent,
} from "@eightblocks/contracts";
import { isOwed } from "@eightblocks/core/live";
import { Button, Muted, Note, SmallTitle, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { CardFields, type CardSettings, whyDeclined } from "../checkout/card-fields";
import type { Elements, StripeScript } from "../checkout/stripe";

const LOOKS = 12;
const LOOK_EVERY_MS = 1000;

/** Pays an invoice of ours: by card at once, or from a bank account, which takes some days (Web 13.14). */
export function PayBill({
  company,
  bill: b,
  payment,
}: {
  readonly company: string;
  readonly bill: BusinessBillPage;
  readonly payment: CardSettings;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [bank, setBank] = useState<string | null>(null);
  const cards = useRef<{ stripe: StripeScript; elements: Elements } | null>(null);
  const ready = useCallback((stripe: StripeScript, elements: Elements) => {
    cards.current = { stripe, elements };
  }, []);
  const params = { company, number: b.number };

  /** Only the server knows how it ended, and it hears it a moment later. */
  const untilItIsKnown = async () => {
    for (let n = 0; n < LOOKS; n++) {
      const now = await askApi(getBusinessBill, { params });
      if (!isOwed(now.state)) break;
      await new Promise((r) => setTimeout(r, LOOK_EVERY_MS));
    }
    router.refresh();
    window.scrollTo({ top: 0 });
  };
  const pay = () =>
    void run(
      async (key) => {
        const card = cards.current;
        if (!card) return setWrong("The card fields are not ready yet. One moment.");
        const { error } = await card.elements.submit();
        // The fields say it themselves.
        if (error) return;
        const made = await card.stripe.createConfirmationToken({
          elements: card.elements,
          params: {
            payment_method_data: { billing_details: { name: b.company.name, email: b.company.email } },
          },
        });
        if (!made.confirmationToken)
          return setWrong(made.error?.message ?? "The card fields did not answer. Please try again.");
        const answer = await askApi(
          payBusinessBill,
          { params, body: { cardToken: made.confirmationToken.id, totalCents: b.totalCents } },
          { key },
        );
        if (answer.status === "declined") return setWrong(whyDeclined(answer.because));
        if (answer.status === "bank_asks") return setBank(answer.browserSecret);
        router.refresh();
        window.scrollTo({ top: 0 });
      },
      (error) => {
        if (error.code === "total_changed") {
          router.refresh();
          return "Something was added since you looked. Here is the new total.";
        }
        if (error.code === "too_late") {
          router.refresh();
          return "Somebody has paid it already.";
        }
        if (error.code === "no_answer" || error.code === "helper_silent") {
          void untilItIsKnown().catch(() => undefined);
          return "The connection dropped. We are looking whether it got through. Please do not pay again yet.";
        }
        return null;
      },
    );
  const goToBank = () =>
    void run(async () => {
      if (!bank || !cards.current) return;
      const { error } = await cards.current.stripe.handleNextAction({ clientSecret: bank });
      setBank(null);
      if (error) return setWrong("Your bank could not confirm that it is you. Nothing was paid.");
      await untilItIsKnown();
    });
  return (
    <Stack gap={18} as="section" aria-label="Pay it">
      <SmallTitle as="h2">Pay it</SmallTitle>
      <CardFields payment={payment} total={b.totalCents} use="bill" onReady={ready} />
      {bank ? (
        <Note kind="look" title="Your bank asks if it is you">
          <span>It opens in a small window. Nothing is paid before you have answered.</span>
          <div style={{ paddingTop: 8 }}>
            <Button look="second" small busy={busy} onClick={goToBank}>
              Go to my bank
            </Button>
          </div>
        </Note>
      ) : (
        <Button full busy={busy} onClick={pay}>
          Pay {w.usd(b.totalCents)}
        </Button>
      )}
      <Wrong>{wrong}</Wrong>
      <Muted size={14} as="p">
        A card pays at once. A bank transfer takes about four workdays, and costs your roasters less.
      </Muted>
    </Stack>
  );
}

/** They have paid the roaster directly. The roaster still has to find it at its bank. */
export function SentIt({
  company,
  number,
  shop,
}: {
  readonly company: string;
  readonly number: string;
  readonly shop: string;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={8}>
      <div>
        <Button
          look="second"
          busy={busy}
          onClick={() =>
            void run(async () => {
              await askApi(saidBillSent, { params: { company, number } });
              router.refresh();
            })
          }
        >
          I sent it
        </Button>
      </div>
      <Muted size={14}>{shop} hears it, so nobody reminds you.</Muted>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
