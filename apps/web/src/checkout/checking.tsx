"use client";

import { ApiError, getCheckout } from "@eightblocks/contracts";
import { Button, ButtonLink, P, Stack, Timeline, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { paths } from "../paths";

/** The connection dropped, or the bank is slow. Asks every two seconds until it knows (Web 2.12). */
export function CheckingPayment({
  id,
  stands,
  totalCents,
}: {
  readonly id: string;
  readonly stands: "nobody_knows" | "not_paid";
  readonly totalCents: number;
}) {
  const router = useRouter();
  const [now, setNow] = useState(stands);
  const [busy, setBusy] = useState(false);
  const look = useCallback(async () => {
    try {
      const c = await askApi(getCheckout, { params: { id } });
      if (c.status === "paid") router.refresh();
      else if (c.status !== "open" || !c.paying) setNow("not_paid");
    } catch (error) {
      // Without a connection we ask again. Everything else is a real answer.
      if (error instanceof ApiError && error.code === "not_found") setNow("not_paid");
    }
  }, [id, router]);
  useEffect(() => {
    if (now !== "nobody_knows") return;
    const again = setInterval(look, 2000);
    return () => clearInterval(again);
  }, [now, look]);

  if (now === "not_paid") {
    return (
      <>
        <Stack gap={10}>
          <ToolTitle>The payment did not go through</ToolTitle>
          <P size={17}>You have not been charged. Your bag is still here.</P>
        </Stack>
        <ButtonLink to={paths.checkout} full>
          Try again
        </ButtonLink>
        <ButtonLink to={paths.bag} look="second" full>
          Back to my bag
        </ButtonLink>
      </>
    );
  }
  return (
    <>
      <Stack gap={10}>
        <ToolTitle>We are checking your payment</ToolTitle>
        <P size={17}>
          Please do not pay again. If it went through, your order opens here by itself, usually within a
          minute.
        </P>
      </Stack>
      <Timeline
        steps={[
          {
            name: `You pressed Pay${totalCents > 0 ? ` ${w.usd(totalCents)}` : ""}`,
            detail: "Just now",
            state: "done",
          },
          { name: "We ask your bank", detail: "Now", state: "next" },
          { name: "Your order, or your bag back", detail: "We email you when it is paid", state: "later" },
        ]}
      />
      <Button
        full
        busy={busy}
        onClick={async () => {
          setBusy(true);
          await look();
          setBusy(false);
        }}
      >
        Check now
      </Button>
      <ButtonLink to="/" look="second" full>
        Close this page
      </ButtonLink>
    </>
  );
}
