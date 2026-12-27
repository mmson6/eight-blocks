"use client";

import { answerDetails } from "@eightblocks/contracts";
import { Button, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** The yes carries the name of whoever pressed (Web 9.9). */
export function StillRight({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={12}>
      <Wrong>{wrong}</Wrong>
      <div>
        <Button
          full="phone"
          busy={busy}
          onClick={() =>
            void run(
              async () => {
                await askApi(answerDetails, { params: { shop } });
                router.refresh();
              },
              (error) => (error.code === "too_late" ? "This was answered already." : null),
            )
          }
        >
          Yes, all of it is right
        </Button>
      </div>
    </Stack>
  );
}
