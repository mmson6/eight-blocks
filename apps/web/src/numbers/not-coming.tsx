"use client";

import { greenNotComing } from "@eightblocks/contracts";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** An order that was called off, or never came. */
export function NotComing({
  shop,
  id,
  word,
}: {
  readonly shop: string;
  readonly id: string;
  readonly word: string;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <button
        type="button"
        className="quiet-answer"
        aria-label={`It is not coming: ${word}`}
        aria-busy={busy || undefined}
        onClick={() =>
          void run(async () => {
            await askApi(greenNotComing, { params: { shop, id } });
            router.refresh();
          })
        }
      >
        Not coming
      </button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
