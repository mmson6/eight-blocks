import { auth } from "@eightblocks/phone/api/auth";
import { usePress } from "@eightblocks/phone/api/use-press";
import { byOs } from "@eightblocks/phone/look/os";
import { useStatus } from "@eightblocks/phone/me/me";
import { knowsPasskeys } from "@eightblocks/phone/platform/passkey";
import { askApple, askGoogle, canAsk } from "@eightblocks/phone/platform/who";
import { comeInWithKey, keyTrouble } from "@eightblocks/phone/signin/passkeys";
import { useGoIn } from "./go-in";

export type Way = "apple" | "google";
export const WAY_NAMES = { apple: "Apple", google: "Google" } as const;

/** Apple and Google, as far as this device and our server know them. A code by email always works. */
export function useWays() {
  const said = useStatus().data?.signInWith ?? [];
  const goIn = useGoIn();
  const press = usePress();
  const ways = byOs(["apple", "google"] as const, ["google", "apple"] as const).filter(
    (way) => said.includes(way) && canAsk(way),
  );
  const goWith = (way: Way) =>
    void press.run(
      async () => {
        const letter = await (way === "apple" ? askApple() : askGoogle());
        if (!letter) return;
        const { name, ...idToken } = letter;
        await auth("/sign-in/social", {
          provider: way,
          idToken: { ...idToken, ...(name ? { user: { name } } : {}) },
        });
        await goIn();
      },
      (error) =>
        /LINK/i.test(error.code)
          ? "We know this email already. Continue with email, and we send you a code."
          : error.code === "no_answer" || error.code === "too_often"
            ? null
            : `${WAY_NAMES[way]} did not sign you in. Try it once more, or use a code by email.`,
    );
  /** Somebody has saved a passkey in our app for customers or on the website. It opens this door, too. null: this device knows none. */
  const withKey = knowsPasskeys()
    ? () =>
        void press.run(async () => {
          if (await comeInWithKey()) await goIn();
        }, keyTrouble)
    : null;
  return { ways, goWith, withKey, busy: press.busy, wrong: press.wrong };
}
