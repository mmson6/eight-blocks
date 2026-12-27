"use client";

import { ApiError } from "@eightblocks/contracts";
import { useState } from "react";
import { wentWrong } from "../browser/api";
import { auth } from "../browser/sign-in";

const TRIES = 5;
export type CodeStep = "email" | "code" | "ended";
export const isEmail = (text: string): boolean => /^\S+@\S+\.\S+$/.test(text.trim());

/**
 * Signing in with six numbers from an email: asking for them, typing them, and what can go wrong. Two pages use it, the
 * one for signing in (Web 4.1) and the one on which somebody says that a page is theirs (6.4).
 */
export function useEmailCode({
  email,
  onSignedIn,
}: {
  readonly email: string;
  readonly onSignedIn: () => void | Promise<void>;
}) {
  const [step, setStep] = useState<CodeStep>("email");
  const [code, setCode] = useState("");
  const [tries, setTries] = useState(TRIES);
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");
  const to = email.trim().toLowerCase();

  async function send() {
    if (!isEmail(to)) {
      setWrong("Type your email, like name@example.com.");
      return;
    }
    setBusy(true);
    setWrong("");
    try {
      await auth("/email-otp/send-verification-otp", { email: to, type: "sign-in" });
      setSent(step === "code" ? "A new code is on its way. Use the newest email." : "");
      setCode("");
      setTries(TRIES);
      setStep("code");
    } catch (error) {
      setWrong(wentWrong(error));
    }
    setBusy(false);
  }

  async function check(typed = code) {
    const digits = typed.replace(/\D/g, "");
    if (digits.length !== 6) {
      setWrong("The code has 6 numbers.");
      return;
    }
    setBusy(true);
    setWrong("");
    try {
      await auth("/sign-in/email-otp", { email: to, otp: digits });
      await onSignedIn();
      return;
    } catch (error) {
      const why = error instanceof ApiError ? error.code : "";
      const left = tries - 1;
      if (why === "OTP_EXPIRED" || why === "TOO_MANY_ATTEMPTS" || (why === "INVALID_OTP" && left <= 0)) {
        setStep("ended");
      } else if (why === "INVALID_OTP") {
        setTries(left);
        setWrong(`That code is not right. You have ${left} more ${left === 1 ? "try" : "tries"}.`);
      } else {
        setWrong(wentWrong(error));
      }
    }
    setBusy(false);
  }

  /** Six numbers are enough: nobody has to press a button after the last one. */
  function type(text: string) {
    const typed = text.replace(/[^\d ]/g, "");
    setCode(typed);
    if (typed.replace(/\D/g, "").length === 6 && !busy) void check(typed);
  }

  function startAgain() {
    setStep("email");
    setWrong("");
    setSent("");
  }

  return { step, code, type, wrong, setWrong, busy, setBusy, sent, send, check, startAgain };
}
