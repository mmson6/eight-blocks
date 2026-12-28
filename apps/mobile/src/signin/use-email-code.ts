import { useCallback, useState } from "react";
import { ApiError, wentWrong } from "../api/ask";
import { auth } from "../api/auth";
import { feel } from "../platform/feel";
import { goingIn } from "./go-in";

/** The server counts them, too. This is only for the words. */
export const TRIES = 5;
export const isEmail = (text: string): boolean => /^\S+@\S+\.\S+$/.test(text.trim());

/** Asks for six numbers by email. */
export function useEmailCode() {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const send = useCallback(async (typed: string): Promise<boolean> => {
    const email = typed.trim().toLowerCase();
    if (!isEmail(email)) {
      setWrong("Type your email, like name@example.com.");
      feel.no();
      return false;
    }
    setBusy(true);
    setWrong(null);
    try {
      await auth("/email-otp/send-verification-otp", { email, type: "sign-in" });
      goingIn.set({ email });
      return true;
    } catch (error) {
      feel.no();
      setWrong(wentWrong(error));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, wrong, send };
}

export type Checked = "in" | "wrong" | "ended" | { readonly says: string };
export async function checkCode(email: string, digits: string): Promise<Checked> {
  try {
    await auth("/sign-in/email-otp", { email, otp: digits });
    return "in";
  } catch (error) {
    const why = error instanceof ApiError ? error.code : "";
    if (why === "INVALID_OTP") return "wrong";
    if (why === "OTP_EXPIRED" || why === "TOO_MANY_ATTEMPTS") return "ended";
    return { says: wentWrong(error) };
  }
}
