"use client";

// The part of Stripe's own script that we use. The card fields are frames of Stripe, so no card number is ever in our
// page, and our server gets a word that stands for the card (docs/ARCHITECTURE.md, "Paying").

export interface CardElement {
  mount(where: HTMLElement): void;
  on(event: string, tell: (event: Record<string, unknown>) => void): unknown;
  destroy(): void;
}
export interface Elements {
  create(kind: "payment" | "expressCheckout", options?: Record<string, unknown>): CardElement;
  update(options: Record<string, unknown>): void;
  submit(): Promise<{ readonly error?: { readonly message?: string } }>;
}
export interface StripeScript {
  elements(options: Record<string, unknown>): Elements;
  createConfirmationToken(o: { elements: Elements; params?: Record<string, unknown> }): Promise<{
    readonly confirmationToken?: { readonly id: string };
    readonly error?: { readonly message?: string };
  }>;
  handleNextAction(o: { clientSecret: string }): Promise<{
    readonly error?: { readonly message?: string };
    /** When a card was kept and not charged. */
    readonly setupIntent?: { readonly payment_method?: string | { readonly id: string } | null };
  }>;
  /** Opens the window of a bank, in which somebody picks accounts to show us (Web 18.6). */
  collectFinancialConnectionsAccounts(o: { clientSecret: string }): Promise<{
    readonly financialConnectionsSession?: { readonly accounts: readonly unknown[] };
    readonly error?: { readonly message?: string };
  }>;
}
declare global {
  interface Window {
    Stripe?: (key: string) => StripeScript;
  }
}

let loading: Promise<StripeScript> | null = null;

/** Loaded once, and only on pages where somebody pays or shows us an account at their bank. */
export function loadStripe(scriptUrl: string, key: string): Promise<StripeScript> {
  loading ??= new Promise<StripeScript>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.onload = () => (window.Stripe ? resolve(window.Stripe(key)) : reject(new Error("no Stripe")));
    script.onerror = () => {
      loading = null;
      reject(new Error("The card fields did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

/** Our look for the fields in Stripe's frames (packages/ui/src/tokens.css). */
export const appearance = {
  theme: "flat",
  labels: "above",
  variables: {
    fontFamily: "Instrument Sans, system-ui, sans-serif",
    fontSizeBase: "17px",
    colorPrimary: "#2F6FB5",
    colorBackground: "#F5F3EF",
    colorText: "#1E2226",
    colorDanger: "#B3261E",
    borderRadius: "0px",
    spacingUnit: "4px",
  },
  rules: {
    ".Input": { borderBottom: "1px solid #1E2226", padding: "16px" },
    ".Label": { fontSize: "14px", fontWeight: "600" },
  },
};
