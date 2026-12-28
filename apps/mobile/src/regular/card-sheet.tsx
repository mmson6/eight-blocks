import { payRegularWith, type RegularOrderPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Wrong } from "../kit/field";
import { Loaded, Waiting } from "../kit/loaded";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { cardName, useCards, useNewCard } from "../me/cards";
import { feel } from "../platform/feel";
import { PayHost } from "../platform/pay";
import { lateSays, renewRegulars, useRegular } from "./use-regular";
import { nextTurn } from "./words";

/** Which card pays for it (App 7.9). If its time has come, the bank is asked at once. */
export function RegularCardSheet() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const page = useRegular(id);
  return (
    <>
      <Sheet title="Pay with">
        <Loaded of={page} shape={<Waiting />}>
          {(o) => <Cards order={o} />}
        </Loaded>
      </Sheet>
      <PayHost />
    </>
  );
}

function Cards({ order: o }: { readonly order: RegularOrderPage }) {
  const router = useRouter();
  const cards = useCards();
  const fresh = useNewCard();
  const { busy, wrong, run } = usePress();
  const hasFailed = nextTurn(o)?.state === "card_failed" || o.paused?.because === "card";
  const use = async (cardId: string) => {
    let isRefused = false;
    const isDone = await run(async () => {
      const { bank } = await ask(payRegularWith, { params: { id: o.id }, body: { cardId } });
      isRefused = bank === "card_failed";
      await renewRegulars();
    }, lateSays);
    if (!isDone) return;
    if (isRefused) {
      feel.no();
      return say("Your bank said no to this card, too. Try another one");
    }
    feel.done();
    router.back();
    say("This card pays from now on");
  };
  const add = async () => {
    const id = await fresh.add();
    if (id) await use(id);
  };
  return (
    <>
      <Rows>
        {(cards.data?.cards ?? []).map((c) => {
          const isNow = c.id === o.card.id;
          return (
            <Row
              key={c.id}
              icon="card"
              sign="steel"
              title={cardName(c)}
              sub={isNow && hasFailed ? "Try it once more" : undefined}
              on={isNow && !hasFailed}
              off={busy}
              onPress={() => (isNow && !hasFailed ? router.back() : void use(c.id))}
            />
          );
        })}
      </Rows>
      <Wrong>{wrong ?? fresh.wrong}</Wrong>
      <Button kind="soft" icon="plus" onPress={() => void add()} busy={busy || fresh.busy}>
        Add a card
      </Button>
      <T k="note" tone="soft">
        {`We charge this card ${w.everyWeeks(o.everyWeeks)}, when orders for the roast close. Stripe keeps it, and we never see the full number.`}
      </T>
    </>
  );
}
