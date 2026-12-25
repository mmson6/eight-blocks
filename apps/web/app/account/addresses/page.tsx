import { ApiError, listAddresses, listCards } from "@hereabouts/contracts";
import { ButtonLink, Icon, Line, Lines, Muted, P, SmallTitle, Stack } from "@hereabouts/ui";
import type { Metadata } from "next";
import { SavedCards } from "../../../src/account/saved-cards";
import { AccountPage } from "../../../src/frames/account";
import { paths } from "../../../src/paths";
import { ask, askForPage } from "../../../src/server/api";

export const metadata: Metadata = { title: "Addresses and cards", robots: { index: false } };

/** null: Stripe does not answer. The rest of the page does not wait for it. */
const cardsOrNothing = async () => {
  try {
    return (await ask(listCards, {})).cards;
  } catch (error) {
    if (error instanceof ApiError && error.code === "helper_silent") return null;
    throw error;
  }
};

/** Where boxes go, and the cards that somebody keeps (Web 4.4). */
export default async function Page() {
  const { addresses } = await askForPage(listAddresses, {}, paths.addresses);
  const cards = await cardsOrNothing();
  return (
    <AccountPage on="Addresses and cards" here={paths.addresses} title="Addresses and cards">
      <Stack gap={14} as="section">
        <SmallTitle>Addresses</SmallTitle>
        {addresses.length > 0 ? (
          <Lines label="Your addresses">
            {addresses.map((a) => {
              const street = [a.street, a.unit].filter(Boolean).join(", ");
              return (
                <Line
                  key={a.id}
                  title={
                    <>
                      {a.recipient}
                      {a.isDefault && addresses.length > 1 ? <Muted size={14}> Used first</Muted> : null}
                    </>
                  }
                  sub={`${street}, ${a.city}, ${a.region} ${a.postalCode}`}
                >
                  <ButtonLink look="second" small to={paths.address(a.id)} label={`Edit ${street}`}>
                    Edit
                  </ButtonLink>
                </Line>
              );
            })}
          </Lines>
        ) : (
          <P size={16}>None yet. An address you keep is filled in when a roaster ships to you.</P>
        )}
        <div>
          <ButtonLink look="second" small to={paths.address()}>
            <Icon name="plus" size={18} />
            Add an address
          </ButtonLink>
        </div>
      </Stack>
      <Stack gap={14} as="section">
        <SmallTitle>Cards</SmallTitle>
        {cards ? (
          <SavedCards cards={cards} />
        ) : (
          <P size={16}>
            Stripe does not answer right now, so we cannot show your cards. They are safe there.
          </P>
        )}
        <Muted>Cards are stored by Stripe, our payment company. We never see the full number.</Muted>
      </Stack>
    </AccountPage>
  );
}
