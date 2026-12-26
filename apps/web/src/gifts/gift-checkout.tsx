"use client";

import { useRouter } from "next/navigation";
import { type ComponentProps, useEffect, useState } from "react";
import { Checkout } from "../checkout/checkout";
import { type GiftTyped, giftTyped } from "./typed";

/** Paying a gift. What was typed about the friend lies in this tab, so the server cannot draw this page alone. */
export function GiftCheckout({
  form,
  ...checkout
}: Omit<ComponentProps<typeof Checkout>, "gift" | "regular" | "saved"> & {
  /** Where it is typed. Whoever comes without it goes there. */
  readonly form: string;
}) {
  const router = useRouter();
  const [gift, setGift] = useState<GiftTyped | null>(null);
  useEffect(() => {
    const typed = giftTyped();
    if (typed) setGift(typed);
    else router.replace(form);
  }, [router, form]);
  if (!gift) return null;
  return (
    <Checkout
      {...checkout}
      saved={[]}
      gift={{
        to: gift.to,
        note: gift.note || null,
        askEmail: gift.how === "ask" ? gift.email : null,
        form,
      }}
    />
  );
}
