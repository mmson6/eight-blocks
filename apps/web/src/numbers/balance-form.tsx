"use client";

import { saveNumbersSetting, setBalance } from "@eightblocks/contracts";
import { Button, Field, Row, Sheet, Stack, Toggle } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsOf, inField } from "./typed";

function Fields({
  shop,
  cents,
  floor,
  onDone,
}: {
  readonly shop: string;
  readonly cents: number | null;
  readonly floor: number;
  readonly onDone: () => void;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(inField(cents));
  const [least, setLeast] = useState(inField(floor));
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const now = centsOf(amount);
  const never = centsOf(least);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (now === null || never === null) return;
        void run(async () => {
          if (never !== floor)
            await askApi(saveNumbersSetting, { params: { shop }, body: { cashFloor: never } });
          await askApi(setBalance, { params: { shop }, body: { cents: now } });
          onDone();
          router.refresh();
        });
      }}
    >
      <Stack gap={18}>
        <Field
          label="In the bank this morning"
          inputMode="decimal"
          placeholder="$5,400"
          help="The number your banking app shows. Nobody but your team sees it."
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          wrong={tried && now === null ? "Type an amount, like $5,400." : null}
        />
        <Field
          label="Never less than"
          inputMode="decimal"
          help="We point out every day that falls below it."
          value={least}
          onChange={(e) => setLeast(e.target.value)}
          wrong={tried && never === null ? "Type an amount, like $2,500." : null}
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
        </Row>
      </Stack>
    </form>
  );
}

/** One number from the banking app. It stands on the page when there is none yet, else behind a button. */
export const FirstBalance = ({ shop, floor }: { readonly shop: string; readonly floor: number }) => (
  <div style={{ maxWidth: 420 }}>
    <Fields shop={shop} cents={null} floor={floor} onDone={() => {}} />
  </div>
);
export function UpdateBalance({
  shop,
  cents,
  floor,
}: {
  readonly shop: string;
  readonly cents: number;
  readonly floor: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        Update the balance
      </Button>
      {open ? (
        <Sheet title="Update the balance" onClose={() => setOpen(false)} width={480}>
          <Fields shop={shop} cents={cents} floor={floor} onDone={() => setOpen(false)} />
        </Sheet>
      ) : null}
    </>
  );
}

/** "Pay for it when it arrives": the whole page shows what that does. Nothing is saved. */
export function PayLater({
  shop,
  on,
  label,
  sub,
}: {
  readonly shop: string;
  readonly on: boolean;
  readonly label: string;
  readonly sub: string;
}) {
  const router = useRouter();
  const [now, setNow] = useState(on);
  const [, start] = useTransition();
  return (
    <Toggle
      label={label}
      sub={sub}
      on={now}
      onChange={(next) => {
        setNow(next);
        start(() =>
          router.replace(paths.shop(shop, "ahead/cash", next ? { pay: "later" } : {}), { scroll: false }),
        );
      }}
    />
  );
}
