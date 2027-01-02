import { listCards, openCardFields } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { SITE } from "@eightblocks/phone/api/site";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields } from "@eightblocks/phone/kit/field";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { SheetTop } from "@eightblocks/phone/kit/sheet-parts";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import type { HowPaid, PayFor, Paying, Serve } from "./pay.types";

/**
 * A card sheet for the pretend world (apps/stage), in a browser and on a phone that talks to `pnpm demo`. It gives the server the same words
 * that the stage takes for a card, and real cards mean nothing here. In an app for people the sheet of Stripe stands in its place.
 */
type Way = { readonly name: string; readonly token: string };
/** The question of a bank, answered in the pretend world. */
const answerBank = (secret: string, how: "paid" | "declined"): Promise<unknown> =>
  fetch(`${SITE}/test/given/bank`, {
    method: "POST",
    body: JSON.stringify({ payment: secret.replace(/_secret$/, ""), how }),
  });

const APPLE: Way = { name: byOs("Apple Pay", "Google Pay"), token: "card_4242424242426411" };

const shared = makeShared<{
  readonly open: "ways" | "card" | "bank" | null;
  readonly done: ((way: Way | null) => void) | null;
}>({ open: null, done: null });
const askFor = (open: "ways" | "bank"): Promise<Way | null> =>
  new Promise((done) => shared.set({ open, done }));
const close = (way: Way | null) => {
  const { done } = shared.now();
  shared.set({ open: null, done: null });
  done?.(way);
};

/** The stage knows a kept card by its number: `pm_4242…` becomes `card_4242…_kept`. */
const tokenOf = (id: string): string => `card_${id.replace("pm_", "")}_kept`;
const cardName = (c: { readonly brand: string; readonly last4: string }): string =>
  `${c.brand.charAt(0).toUpperCase()}${c.brand.slice(1)} ${c.last4}`;

export const useWallet = (): string | null => APPLE.name;
export const forgetPaying = async (): Promise<void> => undefined;
export const bankSendsBack = (_address: string): void => undefined;

export function usePaying({ hasAccount, again }: PayFor): Paying {
  const cards = useAsk(listCards, {}, { when: hasAccount });
  // As on a phone: this is where Stripe hears who keeps the card.
  const fields = useAsk(
    openCardFields,
    { query: { app: "1", ...(again ? { kept: "1" as const } : {}) } },
    { when: hasAccount },
  );
  const [way, setWay] = useState<Way | null>(null);
  const first = cards.data?.cards[0];
  const now = way ?? (first ? { name: cardName(first), token: tokenOf(first.id) } : null);
  const chosen = useRef(now);
  useEffect(() => {
    chosen.current = now;
  });
  const choose = useCallback(async () => {
    const picked = await askFor("ways");
    if (picked) {
      setWay(picked);
      chosen.current = picked;
    }
    return picked !== null;
  }, []);
  const payWith = useCallback(async (serve: Serve, token: string): Promise<HowPaid> => {
    const said = await serve(token);
    if (!("secret" in said) || !said.asks) return "served" as const;
    const isMe = (await askFor("bank")) !== null;
    await answerBank(said.secret, isMe ? "paid" : "declined");
    return isMe ? ("served" as const) : ("refused" as const);
  }, []);
  const confirm = useCallback(
    async (serve: Serve): Promise<HowPaid> =>
      chosen.current ? payWith(serve, chosen.current.token) : "stopped",
    [payWith],
  );
  const byWallet = useCallback((serve: Serve) => payWith(serve, APPLE.token), [payWith]);
  return {
    state: hasAccount && (cards.isPending || fields.isPending) ? "loading" : "ready",
    chosen: now?.name ?? null,
    choose,
    confirm,
    byWallet,
    retry: () => undefined,
  };
}

export function PayHost() {
  const { open } = shared.useNow();
  const { c, height } = useLook();
  const cards = useAsk(listCards, {}, { when: false });
  const [number, setNumber] = useState("");
  if (!open) return null;
  return (
    <View
      style={{
        position: "absolute",
        inset: 0,
        justifyContent: "flex-end",
        backgroundColor: byOs("rgba(0,0,0,0.22)", "rgba(0,0,0,0.36)"),
        padding: byOs(8, 0),
      }}
    >
      <View
        role="dialog"
        aria-label="Pay with"
        style={{
          backgroundColor: c.sheet,
          borderRadius: byOs(38, 28),
          paddingBottom: 24,
          maxHeight: height - 80,
          overflow: "hidden",
        }}
      >
        <SheetTop
          title={open === "bank" ? "One more step" : open === "card" ? "Add a card" : "Pay with"}
          onClose={() => close(null)}
          handle
        />
        <Box px={20} pt={6} gap={16}>
          {open === "ways" ? (
            <Rows>
              <Row icon="wallet" sign="ink" title={APPLE.name} onPress={() => close(APPLE)} />
              {(cards.data?.cards ?? []).map((card) => (
                <Row
                  key={card.id}
                  icon="card"
                  sign="steel"
                  title={cardName(card)}
                  onPress={() => close({ name: cardName(card), token: tokenOf(card.id) })}
                />
              ))}
              <Row icon="plus" sign="gray" title="Add a card" onPress={() => shared.set({ open: "card" })} />
            </Rows>
          ) : open === "card" ? (
            <>
              <Fields>
                <Field
                  name="Number"
                  value={number}
                  onChange={(text) => {
                    setNumber(text);
                    // The keyboard lies over the button. The one of Stripe goes by itself, too.
                    if (text.replace(/\D/g, "").length === 16) Keyboard.dismiss();
                  }}
                  placeholder="1234 1234 1234 1234"
                  inputMode="numeric"
                />
              </Fields>
              <Button
                off={number.replace(/\D/g, "").length < 16}
                onPress={() => {
                  const digits = number.replace(/\D/g, "");
                  close({ name: `Visa ${digits.slice(-4)}`, token: `card_${digits}` });
                }}
              >
                Save card
              </Button>
            </>
          ) : (
            <>
              <Button onPress={() => close(APPLE)}>Continue to my bank</Button>
              <Button kind="plain" onPress={() => close(null)}>
                Pay another way
              </Button>
            </>
          )}
        </Box>
      </View>
    </View>
  );
}
