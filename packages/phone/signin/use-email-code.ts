import { isEmail } from "@eightblocks/words";
import { useCallback, useState } from "react";
import { ApiError, wentWrong } from "../api/ask";
import { auth } from "../api/auth";
import { feel } from "../platform/feel";
import { goingIn } from "./going-in";

/** The server counts them, too. This is only for the words. */
export const TRIES = 5;

const forSigningIn = async (email: string): Promise<void> => {
  await auth("/email-otp/send-verification-otp", { email, type: "sign-in" });
  goingIn.set({ email });
};
/** Asks for six numbers by email. */
export function useEmailCode(ask: (email: string) => Promise<unknown> = forSigningIn) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const send = useCallback(
    async (typed: string): Promise<boolean> => {
      const email = typed.trim().toLowerCase();
      if (!isEmail(email)) {
        setWrong("Type your email, like name@example.com.");
        feel.no();
        return false;
      }
      setBusy(true);
      setWrong(null);
      try {
        await ask(email);
        return true;
      } catch (error) {
        feel.no();
        setWrong(wentWrong(error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [ask],
  );
  return { busy, wrong, send, clear: useCallback(() => setWrong(null), []) };
}

export type Checked = "in" | "wrong" | "ended" | { readonly says: string };
export const checkCode = (email: string, otp: string): Promise<Checked> =>
  checked(() => auth("/sign-in/email-otp", { email, otp }));
export async function checked(work: () => Promise<unknown>): Promise<Checked> {
  try {
    await work();
    return "in";
  } catch (error) {
    const why = error instanceof ApiError ? error.code : "";
    if (why === "INVALID_OTP") return "wrong";
    if (why === "OTP_EXPIRED" || why === "TOO_MANY_ATTEMPTS") return "ended";
    return { says: wentWrong(error) };
  }
}
