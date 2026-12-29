import { listCards, removeCard } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { View } from "react-native";
import { cardName, type KeptCard, useCards, useNewCard } from "../me/cards";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";
import { PayHost } from "../platform/pay";

/** The cards that Stripe keeps for somebody (App 8.14 and 8.15). We know the last four numbers. */
export function CardsScreen() {
  const me = useMe();
  const page = useCards();
  const fresh = useNewCard();
  const { busy, wrong, run } = usePress();
  if (me === null) return <NeedsAccount title="Cards" />;
  const add = () =>
    void fresh.add().then((id) => {
      if (id) say("This card is ready for your next order");
    });
  const remove = (card: KeptCard) =>
    askUser({
      title: `Remove ${cardName(card)}?`,
      text: "Orders that are paid stay paid, and a refund still goes back to it.",
      buttons: [
        { name: "Keep it", kind: "cancel" },
        {
          name: "Remove",
          kind: "danger",
          run: () =>
            void run(
              async () => {
                await ask(removeCard, { params: { id: card.id } });
                await renew(listCards);
                say("Removed");
              },
              (error) =>
                error.details.why === "regular"
                  ? "A regular order is paid with this card. Pick another card there first, then you can remove this one."
                  : null,
            ),
        },
      ],
    });
  return (
    <>
      <Page
        title="Cards"
        home={paths.you}
        right={<Round icon="plus" label="Add a card" onPress={add} />}
        onRefresh={page.refetch}
      >
        <Loaded of={page}>
          {({ cards }) =>
            cards.length === 0 ? (
              <Card p={20} gap={14}>
                <T k="coffee">None yet.</T>
                <T k="body" tone="soft">
                  A card that you save when you pay stands here. Stripe keeps it, and we never see the full
                  number.
                </T>
                <Button onPress={add} busy={fresh.busy}>
                  Add a card
                </Button>
              </Card>
            ) : (
              <Box gap={byOs(26, 24)}>
                {cards.map((card) => (
                  <Box key={card.id} gap={12}>
                    <Picture card={card} isOnly={cards.length === 1} />
                    <Rows>
                      <Row
                        title="Remove"
                        tone="danger"
                        label={`Remove ${cardName(card)}`}
                        onPress={() => remove(card)}
                        off={busy}
                      />
                    </Rows>
                  </Box>
                ))}
              </Box>
            )
          }
        </Loaded>
        <Wrong>{wrong ?? fresh.wrong}</Wrong>
      </Page>
      <PayHost />
    </>
  );
}

const two = (n: number): string => String(n % 100).padStart(2, "0");
function Picture({ card, isOnly }: { readonly card: KeptCard; readonly isOnly: boolean }) {
  const [brand] = cardName(card).split(" ");
  return (
    <View
      accessible
      accessibilityLabel={`${cardName(card)}, until ${two(card.endsMonth)}/${two(card.endsYear)}`}
      style={{
        minHeight: isOnly ? 216 : 150,
        borderRadius: byOs(24, 20),
        padding: 22,
        justifyContent: "space-between",
        gap: 24,
        backgroundColor: "#3E6A94",
        backgroundImage: "linear-gradient(140deg, #5C7FA6, #2C4560)",
      }}
    >
      <T k="card" color="#FFFFFF" right>
        {brand}
      </T>
      <Box gap={2}>
        <T k="coffee" color="#FFFFFF">{`•••• ${card.last4}`}</T>
        <T k="text" color="#FFFFFF">{`${two(card.endsMonth)} / ${two(card.endsYear)}`}</T>
      </Box>
    </View>
  );
}
