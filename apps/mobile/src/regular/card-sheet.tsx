import { payRegularWith, type RegularOrderPage } from "@eightblocks/contracts";
import { comesNext } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded, Waiting } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { cardName, useCards, useNewCard } from "../me/cards";
import { paths } from "../paths";
import { PayHost } from "../platform/pay";
import { lateSays, renewRegulars, useRegular } from "./use-regular";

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
  const back = useBack(paths.regular(o.id));
  const cards = useCards();
  const fresh = useNewCard();
  const { busy, wrong, run } = usePress();
  const hasFailed = comesNext(o.turns)?.state.is === "card_failed" || o.state.is === "waits_for_card";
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
    back();
    say("This card pays from now on");
  };
  const add = async () => {
    const id = await fresh.add();
    if (id) await use(id);
  };
  return (
    <>
      <Loaded of={cards} shape={<Waiting />}>
        {({ cards: all }) => (
          <Rows>
            {all.map((c) => {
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
                  onPress={() => (isNow && !hasFailed ? back() : void use(c.id))}
                />
              );
            })}
          </Rows>
        )}
      </Loaded>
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
