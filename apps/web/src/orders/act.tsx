"use client";

import {
  ApiError,
  type BagWish,
  cancelOrder,
  type Order,
  receiptAgain,
  reportProblem,
  sendToFriend,
} from "@hereabouts/contracts";
import {
  Button,
  ButtonLink,
  type ButtonLook,
  Field,
  Money,
  Muted,
  P,
  Panel,
  Sheet,
  Stack,
  Text,
} from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { withLine } from "../bag/cookie";
import { bagNow, saveBag } from "../bag/use-bag";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";
import { cardOf } from "./order-words";

/** Runs one call at a time and says what went wrong. A key goes with every call that moves money. */
export function useCall() {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  async function run(work: (key: string) => Promise<void>, says?: (error: ApiError) => string | null) {
    if (busy) return;
    setBusy(true);
    setWrong("");
    try {
      await work(crypto.randomUUID());
    } catch (error) {
      setWrong((error instanceof ApiError && says?.(error)) || wentWrong(error));
      setBusy(false);
      return;
    }
    setBusy(false);
  }
  return { busy, wrong, setWrong, run };
}

export const Wrong = ({ children }: { readonly children: ReactNode }) =>
  children ? (
    <Text as="p" tone="error" role="alert">
      {children}
    </Text>
  ) : null;

/** The same coffees go into the bag, and the bag opens. */
export function BuyAgain({
  again,
  look,
  small,
  grow,
  label = "Buy again",
}: {
  readonly again: readonly BagWish[];
  readonly look?: ButtonLook["look"];
  readonly small?: boolean;
  readonly grow?: boolean;
  readonly label?: string;
}) {
  const router = useRouter();
  if (again.length === 0) return null;
  return (
    <Button
      {...(look ? { look } : {})}
      {...(small ? { small } : {})}
      {...(grow ? { className: "grow-phone" } : {})}
      onClick={() => {
        saveBag(again.reduce((bag, line) => withLine(bag, line), bagNow()));
        router.push(paths.bag);
      }}
    >
      {label}
    </Button>
  );
}

/** "Cancel" (Web 3.9), or why it is too late for that (3.10). */
export function CancelOrder({ order: o, open: first }: { readonly order: Order; readonly open?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(first ?? false);
  // Somebody else was faster: the shop closed the roast while this page was open.
  const [late, setLate] = useState(!o.allowed.includes("cancel"));
  const { busy, wrong, run } = useCall();
  const close = () => {
    setOpen(false);
    if (first) router.replace(paths.order(o.number), { scroll: false });
  };
  const shop = w.shortShop(o.shop.name);
  const amount = o.replaces ? null : o.money.totalCents;

  const cancel = () =>
    run(
      async (key) => {
        await askApi(cancelOrder, { params: { number: o.number } }, { key });
        setOpen(false);
        router.replace(paths.order(o.number));
        router.refresh();
      },
      (error) => {
        if (error.code === "too_late" || error.code === "changed_meanwhile") setLate(true);
        return null;
      },
    );

  return (
    <>
      <Button look="second" onClick={() => setOpen(true)}>
        Cancel
      </Button>
      {open && !late ? (
        <Sheet title="Cancel this order?" onClose={close}>
          <Stack gap={8}>
            {o.items.map((i) => (
              <Text key={i.id} as="p" strong>
                {i.name}, {i.quantity > 1 ? `${w.count(i.quantity, "bag")} of ${i.size}` : i.size}
              </Text>
            ))}
            <Muted as="p">
              {o.changeUntil
                ? `${shop} starts roasting after ${w.dayAndTime(o.changeUntil, o.shop.timeZone, o.today)}. Until then you can cancel and get everything back.`
                : "You can cancel and get everything back until it is set aside for you."}
            </Muted>
          </Stack>
          {amount ? (
            <Panel>
              <Money
                rows={[{ label: `Back to ${cardOf(o.payment.card)}`, value: w.usd(amount), kind: "sum" }]}
              />
            </Panel>
          ) : (
            <Muted as="p">
              This is a new bag, so there is nothing to pay. The money for the first one, {w.usd(paidFor(o))},
              goes back to {cardOf(o.payment.card)}.
            </Muted>
          )}
          {o.payment.withShops.length > 0 ? (
            <Muted size={14}>Your order from {w.list([...o.payment.withShops])} is not affected.</Muted>
          ) : null}
          <Wrong>{wrong}</Wrong>
          <Stack gap={10}>
            <Button look="danger" full busy={busy} onClick={cancel}>
              {amount ? `Cancel and refund ${w.usd(amount)}` : "Cancel it"}
            </Button>
            <Button look="second" full onClick={close}>
              Keep my order
            </Button>
          </Stack>
        </Sheet>
      ) : null}
      {open && late ? (
        <Sheet
          title={o.roastedOn ? "This coffee is already roasted" : "The roast is already planned"}
          onClose={close}
        >
          <P>
            {o.changeUntil
              ? `Orders closed ${w.dayAndTime(o.changeUntil, o.shop.timeZone, o.today)}. `
              : `${shop} has set it aside for you. `}
            We cannot cancel coffee that {o.roastedOn ? "was" : "is"} roasted for you.
          </P>
          {o.get === "pickup" && o.shipInstead ? (
            <P>
              If you cannot pick it up{o.holdUntil ? ` by ${w.day(o.holdUntil, o.today)}` : ""}, {shop} can
              ship it once. You pay the postage, {w.usd(o.shipInstead.cents)}.
            </P>
          ) : null}
          <Stack gap={10}>
            {o.get === "pickup" && o.shipInstead ? (
              <ButtonLink to={paths.order(o.number, "ship")} full>
                Ship it to me, {w.usd(o.shipInstead.cents)}
              </ButtonLink>
            ) : null}
            {o.get === "pickup" ? (
              <ButtonLink to={paths.order(o.number, "code")} look="second" full>
                A friend will pick it up
              </ButtonLink>
            ) : null}
            <ButtonLink to={paths.order(o.number, "problem")} look="second" full>
              Something is wrong with it
            </ButtonLink>
          </Stack>
        </Sheet>
      ) : null}
    </>
  );
}
const paidFor = (o: Order): number => o.items.reduce((n, i) => n + i.cents, 0);

/** Somebody stands before a closed door. One tap tells the shop, and the page asks what to do now (Web 3.21). */
export function ShopIsClosed({ order: o }: { readonly order: Order }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        look="second"
        busy={busy}
        onClick={() =>
          run(async (key) => {
            await askApi(
              reportProblem,
              { params: { number: o.number }, body: { kind: "shop_closed" } },
              { key },
            );
            router.refresh();
            window.scrollTo({ top: 0 });
          })
        }
      >
        The shop is closed
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** "Email it again" (Web 3.5). */
export function ReceiptAgain({ checkoutId }: { readonly checkoutId: string }) {
  const [sent, setSent] = useState(false);
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        look="second"
        full
        busy={busy}
        onClick={() =>
          run(
            async () => {
              await askApi(receiptAgain, { params: { id: checkoutId }, body: {} });
              setSent(true);
            },
            (error) =>
              error.code === "too_often"
                ? "It went out several times already. Please look in your spam folder."
                : null,
          )
        }
      >
        Email it again
      </Button>
      {sent ? (
        <Muted as="p" size={14} role="status">
          It is on its way.
        </Muted>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </>
  );
}

export const Print = () => (
  <Button look="second" full onClick={() => window.print()}>
    Print
  </Button>
);

/** Somebody else picks it up. They get the code and the way there by email (Web 3.6). */
export function SendToFriend({ order: o }: { readonly order: Order }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = (event: FormEvent) => {
    event.preventDefault();
    const to = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) return setWrong("Type an email, like name@example.com.");
    void run(async () => {
      await askApi(sendToFriend, { params: { number: o.number }, body: { email: to } });
      setSentTo(to);
      setOpen(false);
      setEmail("");
    });
  };
  return (
    <>
      {sentTo ? (
        <Text as="p" role="status" align="center">
          We sent the code and the way there to {sentTo}.
        </Text>
      ) : null}
      <Button look="second" full onClick={() => setOpen(true)}>
        Send to a friend
      </Button>
      {open ? (
        <Sheet title="Who picks it up?" onClose={() => setOpen(false)}>
          <form onSubmit={send} noValidate className="stack" style={{ gap: 16 }}>
            <P>
              They get an email with this code, the address, and the hours of {o.shop.name}. Nothing about
              your payment stands in it.
            </P>
            <Field
              label="Their email"
              type="email"
              name="friend"
              inputMode="email"
              value={email}
              wrong={wrong}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" full busy={busy}>
              Send
            </Button>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
