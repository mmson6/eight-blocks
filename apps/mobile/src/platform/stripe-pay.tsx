import { openCardFields, paymentSettings } from "@eightblocks/contracts";
import {
  confirmPaymentSheetPayment,
  createPlatformPayPaymentMethod,
  handleNextAction,
  handleURLCallback,
  initPaymentSheet,
  initStripe,
  isPlatformPaySupported,
  type PaymentSheet,
  PaymentSheetError,
  PlatformPay,
  PlatformPayError,
  presentPaymentSheet,
  resetPaymentSheetCustomer,
} from "@stripe/stripe-react-native";
import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "../api/ask";
import { IS_AT_HOME } from "../api/site";
import { colorsOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import type { HowPaid, PayFor, Paying, Serve, Served } from "./pay.types";

const NAME = Constants.expoConfig?.name ?? "";
const SCHEME = Constants.expoConfig?.scheme as string;
/** The same name as in app.config.ts. */
const MERCHANT = `merchant.${((Constants.expoConfig?.extra?.site as string) ?? "https://")
  .replace(/^https?:\/\//, "")
  .split(".")
  .reverse()
  .join(".")}`;

let started: string | null = null;
async function startStripe(): Promise<string> {
  const { browserKey } = await ask(paymentSettings, {});
  if (started !== browserKey) {
    await initStripe({ publishableKey: browserKey, merchantIdentifier: MERCHANT, urlScheme: SCHEME });
    started = browserKey;
  }
  return browserKey;
}

const isTest = (key: string): boolean => key.startsWith("pk_test");
/** What the phone calls it, and null where nobody has set it up. */
export function useWallet(): string | null {
  const { data } = useQuery({
    queryKey: ["wallet"],
    staleTime: 600_000,
    queryFn: async () => {
      const key = await startStripe();
      return !IS_AT_HOME && isPlatformPaySupported({ googlePay: { testEnv: isTest(key) } });
    },
  });
  return data ? byOs("Apple Pay", "Google Pay") : null;
}

/** The card sheet in our colors. The rest of it belongs to Stripe, and card numbers never reach us. */
function appearance() {
  const of = (isDark: boolean) => {
    const c = colorsOf(isDark);
    return {
      primary: c.blue,
      background: c.sheet,
      componentBackground: isDark ? "#2A2C2F" : "#FFFFFF",
      componentBorder: isDark ? "#3A3D41" : "#E3E0DA",
      componentDivider: isDark ? "#3A3D41" : "#E3E0DA",
      primaryText: c.ink,
      secondaryText: c.soft,
      componentText: c.ink,
      placeholderText: c.soft,
      icon: c.soft,
      error: c.danger,
    };
  };
  return {
    colors: { light: of(false), dark: of(true) },
    shapes: { borderRadius: byOs(16, 14), borderWidth: 0.75 },
    primaryButton: { shapes: { borderRadius: byOs(25, 28) } },
  };
}

const WALLET = byOs("Apple Pay", "Google Pay");

/** Paying with Stripe's own sheet: Apple Pay or Google Pay, the cards somebody keeps, and a new one. */
export function usePaying({ totalCents, name, email, hasAccount, again }: PayFor): Paying {
  const { dark } = useLook();
  const [state, setState] = useState<Paying["state"]>("loading");
  const [chosen, show] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const serve = useRef<Serve | null>(null);
  /** The same as `chosen`, also for a press that began before the page was drawn again. */
  const now = useRef<string | null>(null);
  const setChosen = useCallback((label: string | null) => {
    now.current = label;
    show(label);
  }, []);
  const isWorth = totalCents >= 50 || again === "keep";

  // A new sheet forgets the card that was typed into the last one. So another total makes no new sheet: it shows no amount, our server
  // says what is charged, and a wallet gets the amount below. Another name makes none, either.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the amount and the name of the first drawing are enough
  useEffect(() => {
    if (!isWorth) return;
    let gone = false;
    setState("loading");
    void (async () => {
      const key = await startStripe();
      const fields = hasAccount
        ? await ask(openCardFields, { query: { app: "1", ...(again ? { kept: "1" as const } : {}) } }).catch(
            () => null,
          )
        : null;
      // Without knowing whose card it is, nobody could keep it for the next time.
      if (again === "regular" && !fields?.holder) throw new Error("no holder");
      const { error, paymentOption } = await initPaymentSheet({
        merchantDisplayName: NAME,
        customFlow: true,
        ...(fields?.browserSecret && fields.holder
          ? { customerId: fields.holder, customerSessionClientSecret: fields.browserSecret }
          : {}),
        applePay: { merchantCountryCode: "US" },
        googlePay: { merchantCountryCode: "US", testEnv: isTest(key) },
        returnURL: `${SCHEME}://stripe`,
        style: dark ? "alwaysDark" : "alwaysLight",
        appearance: appearance(),
        defaultBillingDetails: { name, email },
        allowsDelayedPaymentMethods: false,
        intentConfiguration: {
          mode:
            again === "keep"
              ? { currencyCode: "USD", setupFutureUsage: "OffSession" }
              : {
                  amount: totalCents,
                  currencyCode: "USD",
                  ...(again === "regular" ? { setupFutureUsage: "OffSession" as const } : {}),
                },
          confirmationTokenConfirmHandler: (token, done) => {
            void (async () => {
              const said = (await serve.current?.(token.id)) ?? { no: "" };
              done(
                "secret" in said
                  ? { clientSecret: said.secret }
                  : {
                      error: {
                        code: "Failed",
                        message: said.no,
                        localizedMessage: said.no,
                      } as PaymentSheet.IntentCreationError,
                    },
              );
            })();
          },
        },
      });
      if (gone) return;
      if (error) return setState("failed");
      setChosen(paymentOption?.label ?? null);
      setState("ready");
    })().catch(() => {
      if (!gone) setState("failed");
    });
    return () => {
      gone = true;
    };
  }, [isWorth, hasAccount, again, dark, round]);

  const choose = useCallback(async () => {
    const { paymentOption, didCancel, error } = await presentPaymentSheet();
    if (paymentOption) setChosen(paymentOption.label);
    return !error && !didCancel;
  }, [setChosen]);
  const retry = useCallback(() => setRound((n) => n + 1), []);
  const confirm = useCallback(
    async (toServer: Serve, cents: number): Promise<HowPaid> => {
      if (now.current === WALLET && again !== "keep") return byWallet(toServer, cents);
      let said: Served | null = null;
      serve.current = async (token) => {
        said = await toServer(token);
        return said;
      };
      const { error } = await confirmPaymentSheetPayment();
      // An iPhone throws the sheet away once a card went through, and somebody may want to keep a second one.
      if (!error && again === "keep") retry();
      if (!error) return "served";
      if (error.code === PaymentSheetError.Canceled) return "stopped";
      const answer = said as Served | null;
      return answer === null ? "failed" : "secret" in answer ? "refused" : "served";
    },
    [again, retry],
  );
  return { state, chosen, choose, confirm, byWallet, retry };
}

/** Straight with Apple Pay or Google Pay. Their sheet shows the amount, so it is exactly what our server charges. */
async function byWallet(toServer: Serve, cents: number): Promise<HowPaid> {
  const key = await startStripe();
  const about = { merchantCountryCode: "US", currencyCode: "USD" };
  const { paymentMethod, error } = await createPlatformPayPaymentMethod({
    applePay: {
      ...about,
      cartItems: [
        { label: NAME, amount: (cents / 100).toFixed(2), paymentType: PlatformPay.PaymentType.Immediate },
      ],
    },
    googlePay: { ...about, testEnv: isTest(key), merchantName: NAME, label: NAME, amount: cents },
  });
  if (error) return error.code === PlatformPayError.Canceled ? "stopped" : "failed";
  const said = await toServer(paymentMethod.id);
  if (!("secret" in said) || !said.asks) return "served";
  const after = await handleNextAction(said.secret, `${SCHEME}://stripe`);
  return after.error ? "refused" : "served";
}

/** The card sheet does not show the cards of the last person any more. */
export const forgetPaying = async (): Promise<void> => {
  if (started) await resetPaymentSheetCustomer();
};

/** An iPhone comes back from the page of a bank with this address, and the card sheet waits for it. */
export const bankSendsBack = (address: string): void => void handleURLCallback(address).catch(() => false);

/** Only the played card sheet needs a place on the page. */
export const PayHost = (): null => null;
