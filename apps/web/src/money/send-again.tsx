"use client";

import { sendPayoutAgain } from "@eightblocks/contracts";
import { Button } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** The bank had sent it back. A new bank gets it by itself, so this is for a bank that works again. */
export function SendAgain({ shop, id }: { readonly shop: string; readonly id: string }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        look="second"
        small
        busy={busy}
        onClick={() =>
          void run(
            async () => {
              await askApi(sendPayoutAgain, { params: { shop, id } });
              router.refresh();
            },
            (error) =>
              error.details.why === "bank"
                ? "Your bank cannot take money at the moment. Change it first."
                : null,
          )
        }
      >
        Send it again
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
