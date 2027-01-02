import { ApiError, openReceipt } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Button } from "@eightblocks/phone/kit/button";
import { TroubleCard, troubleOf, Waiting } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { inTheApp } from "../links";
import { paths } from "../paths";

/**
 * "View my order" in an email to somebody without an account: this phone may see that payment from now on (App 8.37). `to` is the page
 * that the email is about, and anything else in it is not followed.
 */
export function OpenReceiptScreen() {
  const { token = "", to = "" } = useLocalSearchParams<{ token: string; to?: string }>();
  const router = useRouter();
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` asks once more
  useEffect(() => {
    let isGone = false;
    setError(null);
    ask(openReceipt, { params: { token } }).then(
      ({ checkoutId, numbers }) => {
        if (isGone) return;
        const wanted = /^\/orders\/(EB-\d+(?:-[A-Z])?)(?:[/?]|$)/.exec(to)?.[1];
        const only = numbers.length === 1 ? numbers[0] : undefined;
        const page = wanted && numbers.includes(wanted) ? inTheApp(to) : null;
        router.replace(page ?? (only ? paths.order(only) : paths.done(checkoutId)));
      },
      (why) => !isGone && setError(why),
    );
    return () => {
      isGone = true;
    };
  }, [token, to, round, router]);

  if (error instanceof ApiError && troubleOf(error) === "gone")
    return (
      <Page title="This link is old" home={paths.orders}>
        <T k="body" tone="soft">
          We can send you a new one. It needs the email you ordered with.
        </T>
        <Button to={paths.findOrder}>Find my order</Button>
      </Page>
    );
  return (
    <Page home={paths.orders}>
      {error ? <TroubleCard trouble={troubleOf(error)} again={() => setRound((n) => n + 1)} /> : <Waiting />}
    </Page>
  );
}
