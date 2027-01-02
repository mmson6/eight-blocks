"use client";

import { type AnswerOf, getBank, openBankForm } from "@eightblocks/contracts";
import { Button, ButtonLink, Muted, Note, Stack, Text } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";

type Bank = AnswerOf<typeof getBank>;

// The part of Stripe's script for connected accounts that we use: one form, and what happens when it is left.
interface TheirForm extends HTMLElement {
  setOnExit(tell: () => void): void;
  setOnLoadError?(tell: () => void): void;
}
interface ConnectScript {
  onLoad?: () => void;
  init?(o: {
    publishableKey: string;
    fetchClientSecret: () => Promise<string>;
    appearance?: Record<string, unknown>;
  }): { create(what: "account-onboarding"): TheirForm };
}
declare global {
  interface Window {
    StripeConnect?: ConnectScript;
  }
}

let loading: Promise<Required<Pick<ConnectScript, "init">>> | null = null;
/** Loaded once, and only when an owner wants to see the form. */
function loadConnect(scriptUrl: string): Promise<Required<Pick<ConnectScript, "init">>> {
  loading ??= new Promise((resolve, reject) => {
    const ready = () => {
      const connect = window.StripeConnect;
      if (connect?.init) resolve(connect as Required<Pick<ConnectScript, "init">>);
    };
    window.StripeConnect = window.StripeConnect ?? {};
    window.StripeConnect.onLoad = ready;
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.onload = ready;
    script.onerror = () => {
      loading = null;
      reject(new Error("The form did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

const LOOKS = 10;
const BETWEEN_MS = 2000;

/**
 * Stripe's own form (Web 6.8). It runs in frames of theirs: the tax number and the account number never touch our page.
 * After it is left, the news from Stripe need a moment, so we look a few times.
 */
export function BankForm({
  shop,
  bank: first,
  back,
}: {
  readonly shop: string;
  readonly bank: Bank;
  readonly back: string;
}) {
  const router = useRouter();
  const place = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<"closed" | "loading" | "open" | "checking" | "waits">("closed");
  const [wrong, setWrong] = useState("");
  const [bank, setBank] = useState(first);
  useEffect(() => setBank(first), [first]);

  async function look() {
    setStep("checking");
    for (let n = 0; n < LOOKS; n++) {
      const now = await askApi(getBank, { params: { shop } }).catch(() => null);
      if (now?.ready) {
        setBank(now);
        setStep("closed");
        router.refresh();
        return;
      }
      await new Promise((done) => setTimeout(done, BETWEEN_MS));
    }
    setStep("waits");
  }

  async function open() {
    setWrong("");
    setStep("loading");
    try {
      const connect = await loadConnect(first.scriptUrl);
      const form = connect
        .init({
          publishableKey: first.browserKey,
          fetchClientSecret: async () => (await askApi(openBankForm, { params: { shop } })).secret,
          appearance: {
            variables: { colorPrimary: "#2F6FB5", fontFamily: "Instrument Sans, system-ui, sans-serif" },
          },
        })
        .create("account-onboarding");
      form.setOnExit(() => void look());
      place.current?.replaceChildren(form);
      setStep("open");
    } catch (error) {
      setStep("closed");
      setWrong(
        error instanceof Error && error.message === "The form did not load"
          ? "The form of Stripe did not load. A blocker in your browser may stop it. Switch it off for this page, then try again."
          : wentWrong(error),
      );
    }
  }

  const showsForm = step === "loading" || step === "open";
  return (
    <Stack gap={20}>
      {bank.ready ? (
        <Note
          kind="calm"
          title={
            bank.last4 ? `Your money goes to the account ending ${bank.last4}` : "Your bank is connected"
          }
        >
          <span>Every Friday, for orders picked up or shipped the week before.</span>
        </Note>
      ) : null}
      {bank.isDisputed ? (
        <Note kind="look" live={false} title="Somebody else says that this roastery is theirs">
          <span>A person looks at it within one working day. Until then nobody can change the bank.</span>
        </Note>
      ) : null}
      {step === "waits" ? (
        <Note kind="look" title="Stripe still checks what you typed">
          <span>Often it takes a few minutes, sometimes a day. We write to you if something is missing.</span>
        </Note>
      ) : null}
      <div hidden={bank.isDisputed} className={showsForm || !bank.ready ? "bank-form" : undefined}>
        <div ref={place} hidden={step !== "open"} />
        {step === "open" ? null : bank.ready && step === "closed" ? (
          <Button look="second" onClick={() => void open()}>
            Change the bank
          </Button>
        ) : (
          <div className="bank-form__wait" role="status">
            {step === "checking" ? (
              <Text strong>One moment, Stripe looks at it</Text>
            ) : (
              <>
                <Text strong>Stripe’s own form opens here</Text>
                <Muted style={{ maxWidth: 420 }}>
                  Business type, owner, tax number, bank account. Stripe designs and runs this part. About 10
                  minutes.
                </Muted>
                <Button busy={step === "loading"} onClick={() => void open()}>
                  {bank.ready ? "Change the bank" : "Start"}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {wrong ? (
        <Text as="p" tone="error" role="alert">
          {wrong}
        </Text>
      ) : null}
      <div>
        <ButtonLink look="second" to={paths.shop(shop, back)}>
          {bank.ready ? "Back" : "Later"}
        </ButtonLink>
      </div>
    </Stack>
  );
}
