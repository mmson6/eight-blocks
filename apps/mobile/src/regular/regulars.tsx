import { home, type RegularOrderLine } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Card } from "@eightblocks/phone/kit/rows";
import { Section, Strip } from "@eightblocks/phone/kit/section";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { OneCoffee } from "../shop/coffee-grid";
import { useRegulars } from "./use-regular";

/** Coffee that comes by itself (App 7.1), and before there is any (7.2), or after the last one was stopped (7.12). */
export function RegularsScreen() {
  const { stopped } = useLocalSearchParams<{ stopped?: string }>();
  const me = useMe();
  const page = useRegulars();
  const some = page.data?.regular ?? [];
  return (
    <Page
      title="Regular orders"
      home={paths.orders}
      {...(some.length > 0 ? { right: <Round icon="plus" label="Start another" to={paths.shop} /> } : {})}
      onRefresh={me ? page.refetch : undefined}
    >
      {me === null ? (
        <Never isSignedIn={false} />
      ) : (
        <Loaded of={page}>
          {({ regular, today }) =>
            regular.length > 0 ? (
              <Box gap={14}>
                {regular.map((r) => (
                  <RegularCard key={r.id} regular={r} today={today} isOnly={regular.length === 1} />
                ))}
                {regular.length === 1 && regular[0] ? (
                  <T k="small" tone="soft">
                    {`${w.sentence(w.everyWeeks(regular[0].everyWeeks))}, ${w.count(regular[0].quantity, "bag")}. Tap the card to change it.`}
                  </T>
                ) : null}
              </Box>
            ) : stopped === "1" ? (
              <Card gap={14}>
                <T k="coffee">Nothing regular now.</T>
                <T k="body" tone="soft">
                  Your past orders stay in Orders.
                </T>
                <Button kind="soft" to={paths.shop}>
                  Start another
                </Button>
              </Card>
            ) : (
              <Never isSignedIn />
            )
          }
        </Loaded>
      )}
    </Page>
  );
}

function RegularCard({
  regular: r,
  today,
  isOnly,
}: {
  readonly regular: RegularOrderLine;
  readonly today: string;
  /** With several of them each is smaller, so that all are in sight. */
  readonly isOnly: boolean;
}) {
  const { text } = useLook();
  const field = fieldOf(r.coffee.look.color);
  const { paused } = r;
  // Sold out, or over: nobody knows a day. The one whose money is set aside still comes.
  const isOff =
    (r.notNow === "gone" || r.notNow === "way_gone" || r.notNow === "sold_out") &&
    r.next?.state !== "set_aside";
  const next = isOff ? null : r.next;
  const often = w.sentence(w.everyWeeks(r.everyWeeks));
  const over = paused
    ? paused.because === "card"
      ? "It waits for a card"
      : r.notNow === "gone"
        ? "This coffee is over"
        : r.notNow === "way_gone"
          ? "It waits for you"
          : "Paused"
    : isOff
      ? r.notNow === "gone"
        ? "This coffee is over"
        : r.notNow === "way_gone"
          ? "It waits for you"
          : "Sold out right now"
      : r.notNow === "shop_away" && !next
        ? "They are away"
        : next?.state === "card_failed"
          ? "The card did not work"
          : "Next one roasts";
  const until =
    next?.changeUntil && !paused
      ? `${next.state === "card_failed" ? "Use another card" : "Change it"} until ${w.until(next.changeUntil, next.timeZone, today)}`
      : paused?.until
        ? `Goes on with the roast on ${w.day(paused.until, today)}`
        : "";
  const name = w.shortCoffee(r.coffee.name);
  const k = Math.min(text, 1.3);
  return (
    <On field={field}>
      <Press
        feel="card"
        to={paths.regular(r.id)}
        round={byOs(34, 28)}
        style={{ minHeight: (isOnly ? 400 : 250) * k, backgroundColor: field.field, overflow: "hidden" }}
      >
        <View style={{ position: "absolute", right: isOnly ? -26 : 6, bottom: isOnly ? -40 : -60 }}>
          <BagPicture look={r.coffee.look} height={isOnly ? 330 : 250} alt={next && !paused ? name : ""} />
        </View>
        <Box flex p={20} spread="between" gap={18}>
          <Box gap={isOnly ? 12 : 8}>
            <T tone="soft" w={600}>
              {over}
            </T>
            {next && !paused ? <T k={isOnly ? "dateHuge" : "dateLarge"}>{w.dayNumber(next.on)}</T> : null}
            <Box style={{ maxWidth: 200 }}>
              <T k="card">{next && !paused ? w.longDay(next.on) : name}</T>
              <T k="small" tone="soft">
                {often}
              </T>
            </Box>
          </Box>
          {until ? (
            <T k="small" tone="soft" style={{ width: 170 }}>
              {until}
            </T>
          ) : null}
        </Box>
      </Press>
    </On>
  );
}

function Never({ isSignedIn }: { readonly isSignedIn: boolean }) {
  const here = useHere();
  const { data } = useAsk(
    home,
    { query: here ? { market: here.market, near: here.near } : {} },
    { keep: true, when: here !== null },
  );
  // What they had before comes first, then what is roasted this week.
  const again = data?.again.map((a) => a.coffee) ?? [];
  const coffees = [...again, ...(data?.week ?? []).filter((c) => !again.some((a) => a.id === c.id))].slice(
    0,
    8,
  );
  return (
    <>
      <Card p={20} gap={14}>
        <T k="coffee">Never run out.</T>
        <T k="body" tone="soft">
          Pick a coffee and how often. We take the roast that fits, and tell you the day before each charge.
          Skip or stop with one tap.
        </T>
        {isSignedIn && again.length > 0 ? (
          <Button to={paths.tried}>Pick from my coffees</Button>
        ) : (
          <Button to={paths.shop}>See the coffees</Button>
        )}
      </Card>
      {data && coffees.length > 0 ? (
        <Section title="Coffee to repeat">
          <Strip>
            {coffees.map((c) => (
              <OneCoffee key={c.id} coffee={c} today={data.market.today} width={166} />
            ))}
          </Strip>
        </Section>
      ) : null}
    </>
  );
}
