"use client";

import {
  type HandRefundLook,
  HandRefundWhy,
  lookAtHandRefund,
  type PaymentOrder,
  refundByHand,
} from "@eightblocks/contracts";
import {
  Button,
  Choices,
  Field,
  Money,
  Panel,
  Row,
  Select,
  Sheet,
  SmallTitle,
  Stack,
  Stepper,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, askApi, wentWrong } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

const LOOK_MS = 200;
const NO: Readonly<Record<string, string>> = {
  nothing_left: "All of it went back already.",
  was_free: "This was a new bag, and free. The money is at the first order.",
};
const says = (error: ApiError) =>
  error.code === "with_the_bank"
    ? "The customer went to the bank with this payment. Answer the bank, or accept the loss."
    : typeof error.details.why === "string"
      ? (NO[error.details.why] ?? null)
      : null;

/** Money back by hand: how much, why, and who pays which part, before anybody presses the button (Web 10.4). */
export function RefundButton({ order: o }: { readonly order: PaymentOrder }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        Refund {w.shortShop(o.shop.name)}
      </Button>
      {open ? <RefundSheet order={o} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function RefundSheet({ order: o, onClose }: { readonly order: PaymentOrder; readonly onClose: () => void }) {
  const router = useRouter();
  const shop = w.shortShop(o.shop.name);
  const [part, setPart] = useState<"all" | "some">("all");
  const [bags, setBags] = useState<Readonly<Record<string, number>>>({});
  const [why, setWhy] = useState<HandRefundWhy>("shop_mistake");
  const [note, setNote] = useState("");
  const [look, setLook] = useState<HandRefundLook | null>(null);
  const [noLook, setNoLook] = useState("");
  const { busy, wrong, setWrong, run } = useCall();

  const some = o.items.map((i) => ({ item: i.id, bags: bags[i.id] ?? 0 })).filter((b) => b.bags > 0);
  const body = { why, ...(part === "some" ? { bags: some } : {}) };
  const key = JSON.stringify(body);
  const isEmpty = part === "some" && some.length === 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` holds everything that is asked
  useEffect(() => {
    setNoLook("");
    if (isEmpty) return setLook(null);
    let here = true;
    const wait = setTimeout(() => {
      askApi(lookAtHandRefund, { params: { number: o.number }, body }).then(
        (a) => {
          if (here) setLook(a);
        },
        (error: unknown) => {
          if (!here) return;
          setLook(null);
          setNoLook((error instanceof ApiError && says(error)) || wentWrong(error));
        },
      );
    }, LOOK_MS);
    return () => {
      here = false;
      clearTimeout(wait);
    };
  }, [key, isEmpty, o.number]);

  const send = () => {
    if (!look) return setWrong(isEmpty ? "Choose at least one bag." : "");
    void run(
      async (once) => {
        await askApi(
          refundByHand,
          {
            params: { number: o.number },
            body: { ...body, amountCents: look.amountCents, ...(note.trim() ? { note } : {}) },
          },
          { key: once },
        );
        onClose();
        router.refresh();
      },
      (error) =>
        error.code === "total_changed" || error.code === "changed_meanwhile"
          ? "The sum is another one by now. Close this and look again."
          : says(error),
    );
  };

  return (
    <Sheet title={`Refund ${shop}, ${o.number}`} onClose={onClose}>
      <Stack gap={24}>
        <Choices
          name="how-much"
          legend="How much"
          value={part}
          onChange={setPart}
          options={[
            {
              value: "all",
              title: part === "all" && look ? `Everything, ${w.usd(look.amountCents)}` : "Everything",
              detail: everything(o, part === "all" ? look : null),
            },
            { value: "some", title: "Part of it" },
          ]}
        />
        {part === "some" ? (
          <Stack gap={12}>
            {o.items.map((i) => (
              <Row key={i.id} between gap={16}>
                <Text>
                  {i.name}, {i.size}, {w.grind(i.grind).toLowerCase()}
                </Text>
                <Stepper
                  label={i.name}
                  min={0}
                  max={i.quantity}
                  value={bags[i.id] ?? 0}
                  onChange={(n) => setBags({ ...bags, [i.id]: n })}
                />
              </Row>
            ))}
          </Stack>
        ) : null}
        <Select
          label="Why"
          value={why}
          onChange={(e) => setWhy(HandRefundWhy.parse(e.target.value))}
          options={HandRefundWhy.options.map((v) => ({ value: v, label: w.REFUND_WHY[v] }))}
        />
        <Field
          label="A note for the log"
          optional
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {look ? (
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h3">Who pays</SmallTitle>
              <WhoPays shop={shop} look={look} />
            </Stack>
          </Panel>
        ) : null}
        <Wrong>{wrong || noLook}</Wrong>
        <Row gap={10} wrap>
          <Button busy={busy} disabled={!look} onClick={send}>
            {look ? `Refund ${w.usd(look.amountCents)}` : "Refund"}
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </Stack>
    </Sheet>
  );
}

function everything(o: PaymentOrder, look: HandRefundLook | null): string {
  const postage = look ? look.shippingCents > 0 : o.shippingCents > 0;
  const what = postage ? "Coffee, tax and postage." : "Coffee and tax.";
  return o.discountCents > 0 && (look?.discountBackCents ?? 0) > 0
    ? `${what} The ${w.usd(o.discountCents)} we paid comes back to us`
    : what;
}

const WhoPays = ({ shop, look }: { readonly shop: string; readonly look: HandRefundLook }) => {
  const row = (label: string, cents: number) => (cents === 0 ? null : { label, value: w.usd(cents) });
  return (
    <Money
      rows={[
        row(`${shop}’s next payout`, look.payoutCents),
        row("Commission we give back", look.commissionBackCents),
        row("Sales tax we had set aside", look.taxCents),
        row("Card fee Stripe keeps, from us", look.cardFeeCents),
        row("Postage, from us", look.shippingCents),
        row("We pay it", look.oursCents),
        row("Discount we had paid", -look.discountBackCents),
        { label: "Back to the customer", value: w.usd(look.amountCents), kind: "sum" },
      ]}
    />
  );
};
