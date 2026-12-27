"use client";

import { answerAccessRequest } from "@eightblocks/contracts";
import { Button, Choices, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Answer = "staff" | "owner" | "unknown_person";

/** Nobody gets in without the yes of an owner (Web 6.22). */
export function RequestForm({ shop, id }: { readonly shop: string; readonly id: string }) {
  const router = useRouter();
  const [answer, setAnswer] = useState<Answer>("staff");
  const { busy, wrong, run } = useCall();
  const send = () =>
    run(
      async () => {
        await askApi(answerAccessRequest, { params: { shop, id }, body: { answer } });
        router.push(paths.shop(shop, "team"));
        router.refresh();
      },
      (error) => (error.code === "too_late" ? "This was answered already." : null),
    );
  return (
    <Stack gap={[24, 32]}>
      <Choices
        name="answer"
        legend="Your answer"
        hideLegend
        value={answer}
        onChange={setAnswer}
        options={[
          {
            value: "staff",
            title: "Yes, as staff",
            detail: "Today, the roast plan, orders. No money, no prices",
          },
          { value: "owner", title: "Yes, as an owner", detail: "Everything you can do, payouts too" },
          {
            value: "unknown_person",
            title: "I do not know this person",
            detail: "Nothing changes here, and we look into it",
          },
        ]}
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <Button full="phone" busy={busy} onClick={() => void send()}>
          Send my answer
        </Button>
      </div>
    </Stack>
  );
}
