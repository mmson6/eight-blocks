import {
  ApiError,
  type Bag,
  type EveryWeeks,
  getCheckout,
  home,
  type InputOf,
  listAddresses,
  listOrders,
  listRegularOrders,
  pay,
  startCheckout,
  whoAmI,
} from "@eightblocks/contracts";
import { ask, newKey, wentWrong } from "@eightblocks/phone/api/ask";
import { queries, renew } from "@eightblocks/phone/api/query";
import { useGo } from "@eightblocks/phone/kit/go";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { type Href, useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { BagHere } from "../bag/bag";
import { asked } from "../bag/checked";
import { mayPay } from "../me/may-pay";
import { paths } from "../paths";
import { usePaying } from "../platform/pay";
import type { PayFor, Served } from "../platform/pay.types";
import { addressDoubt } from "./doubt-sheet";
import { type AddressTo, checkout, type TypedAddress, typedOf } from "./state";
import { whyDeclined, whyMore } from "./why";

/** They ask for a face or a finger themselves. */
const WALLET = /^(Apple|Google) Pay$/;

/** What somebody is about to pay for: the bag of this phone, the first of a regular order, or a gift. */
export interface Purchase {
  readonly wish: BagHere;
  /** What stands on the page. */
  readonly bag: Bag;
  readonly me: { readonly name: string; readonly email: string } | null;
  readonly name: string;
  /** Of somebody without an account. */
  readonly email: string;
  /** Null: nothing is sent, or a friend says later where it goes. `keep`: it becomes one of the addresses they keep. */
  readonly to: (AddressTo & { readonly keep: boolean }) | null;
  /** `to` is one of the addresses that they keep. */
  readonly keptId?: string | undefined;
  readonly usePoints: boolean;
  readonly everyWeeks?: EveryWeeks | undefined;
  readonly gift?: InputOf<typeof startCheckout>["body"]["gift"];
  /** What is still missing, before a card is touched. True: nothing is. */
  readonly isComplete: () => boolean;
  /** Orders for a roast closed while they paid, or the last bag went. This is how it stands now. */
  readonly onMissed: (bag: Bag, isSoldOut: boolean) => void;
  /** Where they see what can still be had: "See my bag". */
  readonly look: { readonly name: string; readonly run: () => void };
  readonly changeAddress: () => void;
  /** What happens when the mail does not know the address. Without it, the sheet asks for the address of the bag. */
  readonly onDoubt?: (error: ApiError) => void;
  /** The page or sheet where they can try it once more, if it was not the bag. */
  readonly from?: Href;
  /** Without it, it has to be sent. */
  readonly pickUp?: (() => void) | undefined;
}

/**
 * Paying (App 4.7 to 4.29). It makes the draft orders with the exact postage and tax, asks once more if that is more than the button says,
 * and charges the card. Whatever happens, somebody hears whether money moved.
 */
export function useBuying(p: Purchase) {
  const router = useRouter();
  const go = useGo();
  const state = checkout.useNow();
  const { lines, shops } = asked(p.wish, {});
  const bodyWith = (overruled: boolean) => ({
    lines,
    shops,
    email: p.me ? null : p.email.trim(),
    name: p.name.trim(),
    address: p.to ? { ...p.to, overruled: p.to.overruled || overruled } : null,
    usePoints: p.usePoints,
    ...(p.everyWeeks ? { everyWeeks: p.everyWeeks } : {}),
    ...(p.gift ? { gift: p.gift } : {}),
  });
  const begunBag = state.begun?.asked === JSON.stringify(bodyWith(state.overruled)) ? state.begun.bag : null;
  const bag = begunBag ?? p.bag;
  const total = bag.totalCents;
  const about: PayFor = {
    totalCents: total,
    name: p.name,
    email: p.me?.email ?? p.email,
    hasAccount: p.me !== null,
    ...(p.everyWeeks ? { again: "regular" as const } : {}),
  };
  const paying = usePaying(about);
  const [now, setNow] = useState<"nothing" | "asking" | "paying">("nothing");
  const isBusy = useRef(false);
  /** They pressed "Pay with Apple Pay", whatever else is chosen. */
  const isWallet = useRef(false);

  /** One thing at a time, and every way out says how it ended. */
  async function during(work: () => Promise<void>) {
    if (isBusy.current) return;
    isBusy.current = true;
    setNow("asking");
    try {
      await work();
    } catch (error) {
      explain(error);
    } finally {
      isBusy.current = false;
      setNow("nothing");
    }
  }

  async function press(byWallet = false) {
    if (isBusy.current || !p.isComplete()) return;
    isWallet.current = byWallet;
    if (!byWallet) {
      if (paying.state === "failed") return paying.retry();
      if (paying.chosen === null) {
        if (!(await paying.choose())) return;
      } else if (p.me && !WALLET.test(paying.chosen) && !(await mayPay(w.usd(total)))) return;
    }
    await start();
  }

  /** Everything is said, and a card is chosen. */
  const start = () =>
    during(async () => {
      const it = await begin();
      if (it) await charge(it.id, it.cents);
    });

  /** Makes the draft orders, with the exact postage and tax. If that costs more than the button says, it is asked first. */
  async function begin(): Promise<{ readonly id: string; readonly cents: number } | null> {
    const { begun, overruled } = checkout.now();
    const body = bodyWith(overruled);
    const says = JSON.stringify(body);
    // Nothing is different, only the card: the same checkout goes on.
    if (begun?.asked === says) return { id: begun.id, cents: begun.bag.totalCents };
    const started = await ask(
      startCheckout,
      { body: { ...body, insteadOf: begun?.id ?? null } },
      { key: newKey() },
    );
    checkout.set({ begun: { id: started.checkoutId, asked: says, bag: started.bag } });
    if (started.bag.totalCents > total) {
      askMore(started.bag.totalCents, whyMore(bag, started.bag), started.checkoutId);
      return null;
    }
    return { id: started.checkoutId, cents: started.bag.totalCents };
  }

  function askMore(cents: number, why: string, id: string) {
    askUser({
      title: `Your new total is ${w.usd(cents)}`,
      text: why,
      buttons: [
        { name: "Go back", kind: "cancel" },
        { name: `Pay ${w.usd(cents)}`, run: () => void during(() => charge(id, cents)) },
      ],
    });
  }

  async function charge(id: string, cents: number) {
    /** What the server said. The card sheet only hears whether it may close. */
    let after: (() => void) | null = null;
    let isUnsure = false;
    const how = await (isWallet.current ? paying.byWallet : paying.confirm)(
      async (cardToken): Promise<Served> => {
        setNow("paying");
        try {
          const answer = await ask(
            pay,
            { params: { id }, body: { cardToken, totalCents: cents } },
            { key: newKey() },
          );
          switch (answer.status) {
            case "paid":
            case "working":
              after = () => finish(id);
              return { secret: answer.browserSecret ?? "" };
            case "bank_asks":
              after = () => finish(id);
              return { secret: answer.browserSecret, asks: true };
            case "declined":
              after = () => sayDeclined(answer.because);
              return { no: "Your bank said no." };
            case "changed": {
              const { begun } = checkout.now();
              if (begun) checkout.set({ begun: { ...begun, bag: answer.bag } });
              const before = bag;
              after = () => {
                if (answer.why === "total" || answer.why === "points") {
                  const why =
                    answer.why === "points"
                      ? `Your ${w.count(before.points?.canUse ?? 0, "point")} were used in another order a moment ago.`
                      : whyMore(before, answer.bag, true);
                  if (answer.why === "points" && (answer.bag.points?.canUse ?? 0) === 0)
                    checkout.set({ usePoints: false });
                  askMore(answer.bag.totalCents, why, id);
                } else p.onMissed(answer.bag, answer.why === "sold_out");
              };
              return { no: "Nothing was charged." };
            }
          }
        } catch (error) {
          // The signal dropped while the card was charged. Only the server knows, and the next page asks it (App 4.29).
          if (error instanceof ApiError && (error.code === "no_answer" || error.code === "helper_silent")) {
            isUnsure = true;
            after = () => finish(id);
            return { no: "We are checking your payment." };
          }
          after = () => explain(error);
          return { no: "Nothing was charged." };
        }
      },
      cents,
    );
    if (how === "stopped" && !isUnsure) return;
    if (how === "failed") return sayFailed();
    if (how === "refused") return sayDeclined("ask_the_bank");
    (after as (() => void) | null)?.();
  }

  function finish(id: string) {
    feel.done();
    void renew(home, listOrders, whoAmI, getCheckout, listRegularOrders);
    queries.removeQueries({ queryKey: [listAddresses.id] });
    router.dismissTo(paths.today);
    go(paths.done(id, p.from));
  }

  function sayDeclined(because: string) {
    feel.no();
    askUser({
      title: "Your bank said no",
      text: whyDeclined(because, !p.everyWeeks && !p.gift),
      buttons: [
        { name: "Not now", kind: "cancel" },
        {
          name: "Use another",
          run: () =>
            void paying.choose().then((picked) => {
              isWallet.current = false;
              if (picked) void start();
            }),
        },
      ],
    });
  }

  function sayFailed() {
    feel.no();
    askUser({
      title: "That did not work",
      text: "Nothing was charged. Please try it once more, or use another card.",
      buttons: [{ name: "OK", kind: "cancel" }],
    });
  }

  function explain(error: unknown) {
    feel.no();
    const say = (title: string, text: string, more?: { name: string; run: () => void }) =>
      askUser({
        title,
        text,
        buttons: more ? [{ name: "Not now", kind: "cancel" }, more] : [{ name: "OK", kind: "cancel" }],
      });
    if (!(error instanceof ApiError)) return say("That did not work", wentWrong(error));
    const { code, details } = error as ApiError & { details: Readonly<Record<string, unknown>> };
    if (p.me && (code === "sign_in" || details.field === "email"))
      return say("You are signed out", "Nothing was charged. Please sign in again.", {
        name: "Sign in",
        run: () => go(paths.signin()),
      });
    if (details.why === "goes_on_already")
      return say(
        "You get this coffee regularly already",
        "Would you like more of it each time, or another day? Change the one you have.",
        { name: "See it", run: () => go(paths.regular(String(details.regularId ?? ""))) },
      );
    switch (code) {
      case "code_ended":
        checkout.set({ begun: null });
        return say("That took a while", "So we checked it once more. Please press the button again.");
      case "address_unclear":
        if (p.onDoubt) return p.onDoubt(error);
        // The sheet shows it, and whoever changes it begins with what it was.
        if (p.to) checkout.set({ address: typedOf(p.to) });
        addressDoubt.set({
          keptId: p.keptId ?? null,
          says: String(details.says ?? "unknown"),
          spelled: (details.spelled as TypedAddress | undefined) ?? null,
          // Somebody may have closed the same sheet on another page without an answer. That page must not hear this one.
          answer: null,
        });
        return go(paths.addressDoubt);
      case "does_not_ship_there": {
        const states = (details.shipsTo as string[] | undefined) ?? [];
        const { pickUp, changeAddress } = p;
        return askUser({
          title: `We do not ship to ${w.stateName(String(details.region ?? ""))} yet`,
          text: `Our roasters ship within ${w.list(states.map(w.stateName)) || "their own state"}. ${pickUp ? "You can still pick up at any of them." : "Nothing was charged."}`,
          buttons: [
            { name: "Change address", kind: "cancel", run: changeAddress },
            ...(pickUp ? [{ name: "Pick up", run: pickUp }] : []),
          ],
        });
      }
      case "sold_out":
      case "shop_paused":
      case "roast_closed":
        void queries.invalidateQueries({ queryKey: ["lookAtBag"] });
        return say("Something changed", "Nothing was charged. Look what is still there.", p.look);
      case "update_needed":
        return go(paths.update);
      case "too_often":
        return say("Please wait a few minutes", "Too many tries with this payment. Nothing was charged.");
      case "not_yours":
        return say("We cannot take this order", "Please write to us under Help, and we look at it.");
      default:
        return say("That did not work", `Nothing was charged. ${wentWrong(error)}`);
    }
  }

  return { bag, total, paying, now, press };
}
