import { type Checkout, getRegularOrder } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { paths } from "../paths";

/** After the first one is paid (App 7.4): its roasts from now on, and that every one is their decision. */
export function Started({
  checkout: c,
  regular,
}: {
  readonly checkout: Checkout;
  readonly regular: NonNullable<Checkout["regular"]>;
}) {
  const router = useRouter();
  const page = useAsk(getRegularOrder, { params: { id: regular.id } }, { keep: true });
  const [first] = c.orders;
  const name = page.data ? `${w.shortCoffee(page.data.coffee.name)}, ` : "It comes ";
  return (
    <Page
      leave="none"
      tall
      footer={
        <>
          <Button onPress={() => router.dismissTo(paths.today)}>Done</Button>
          <Button kind="plain" to={paths.regular(regular.id)}>
            Change or skip one
          </Button>
        </>
      }
    >
      <Box gap={8} pt={12}>
        <T k="h1" style={{ fontSize: byOs(36, 34), lineHeight: byOs(40, 38) }}>
          {`${name}${w.everyWeeks(regular.everyWeeks)}.`}
        </T>
        <T k="body" tone="soft">
          You decide before every charge. We tell you a day ahead.
        </T>
      </Box>
      <Rows title="Roast days" note={c.email ? `Receipt sent to ${c.email}` : undefined}>
        {first?.roastOn ? (
          <Row title={w.day(first.roastOn, c.today)} end="First one" to={paths.order(first.number)} />
        ) : null}
        {(page.data?.turns ?? []).slice(0, 2).map((t) => (
          <Row key={t.day} title={w.day(t.on, c.today)} />
        ))}
      </Rows>
    </Page>
  );
}
