import { giftDays } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { TextInput } from "react-native";
import { queries } from "../api/query";
import { onlyThis } from "../bag/checked";
import { useBuying } from "../checkout/buying";
import { addressDoubt } from "../checkout/doubt-sheet";
import { asInput, checkout, type TypedAddress } from "../checkout/state";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { Field, Fields } from "../kit/field";
import { useGo } from "../kit/go";
import { StillComing } from "../kit/loaded";
import { Page } from "../kit/page";
import { Row, Rows } from "../kit/rows";
import { On, T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { useMe } from "../me/visitor";
import { paths } from "../paths";
import { askUser } from "../platform/dialog";
import { feel } from "../platform/feel";
import { PayHost } from "../platform/pay";
import { isEmail } from "../signin/use-email-code";
import { addressOf, gift, LONGEST_NOTE } from "./typed";
import { useGift } from "./use-gift";

/** "Your note" (App 8.11), and paying. */
export function GiftNoteScreen() {
  const it = useGift();
  const me = useMe();
  const { coffee, wish, sums } = it;
  return (
    <>
      {coffee && wish && sums.data && me !== undefined && it.g.to ? (
        <Note it={it} coffee={coffee} wish={wish} bag={sums.data} me={me} />
      ) : (
        <Page title="Your note" home={paths.gift()}>
          {it.g.to ? (
            <StillComing of={[it.page, it.days, sums]} />
          ) : (
            <Button to={paths.gift()}>Pick a coffee first</Button>
          )}
        </Page>
      )}
      <PayHost />
    </>
  );
}

type It = ReturnType<typeof useGift>;
function Note({
  it,
  coffee: c,
  wish,
  bag: seen,
  me,
}: {
  readonly it: It;
  readonly coffee: NonNullable<It["coffee"]>;
  readonly wish: NonNullable<It["wish"]>;
  readonly bag: NonNullable<It["sums"]["data"]>;
  readonly me: ReturnType<typeof useMe> | null;
}) {
  const go = useGo();
  const { c: colors } = useLook();
  const { g } = it;
  const [wrong, setWrong] = useState<Readonly<Record<string, string>>>({});
  const field = fieldOf(c.look.color);
  const name = (me?.name || g.fromName).trim();
  const typed = addressOf(g.address, c.shop.shipsTo[0] ?? "");
  const again = paths.gift(c.shop.slug, c.slug);

  const { bag, total, paying, now, press } = useBuying({
    wish: onlyThis(wish, c.shop.id, "shipping"),
    bag: seen,
    me: me ?? null,
    name,
    email: g.fromEmail,
    to: g.how === "know" ? { ...asInput(typed, g.to), overruled: g.overruled, keep: false } : null,
    usePoints: false,
    gift: {
      to: g.to.trim(),
      note: g.note.trim() || null,
      askEmail: g.how === "ask" ? g.email.trim().toLowerCase() : null,
    },
    isComplete: () => {
      const lacks: Record<string, string> = {
        ...(name ? {} : { name: "Type your name. It stands on the card." }),
        ...(me || isEmail(g.fromEmail) ? {} : { email: "Type your email, like name@example.com." }),
      };
      setWrong(lacks);
      if (Object.keys(lacks).length > 0) feel.no();
      return Object.keys(lacks).length === 0;
    },
    onMissed: (_, isSoldOut) => {
      void queries.invalidateQueries({ queryKey: [giftDays.id] });
      gift.set({ on: null });
      askUser({
        title: isSoldOut ? "The last bag just went" : "Orders for this roast have closed",
        text: "Nothing was charged. Here is what is still there.",
        buttons: [{ name: "OK", kind: "cancel", run: () => go(again) }],
      });
    },
    look: { name: "Look again", run: () => go(again) },
    from: again,
    changeAddress: () => go(again),
    onDoubt: (error) => {
      const spelled = (error.details.spelled as TypedAddress | undefined) ?? null;
      checkout.set({ address: typed });
      addressDoubt.set({
        says: String(error.details.says ?? ""),
        spelled,
        answer: (what) => {
          addressDoubt.set({ answer: null });
          checkout.set({ address: null });
          if (what === "take" && spelled)
            gift.set({ address: { ...spelled, unit: spelled.unit ?? "" }, overruled: false });
          else gift.set({ overruled: true });
        },
      });
      go(paths.addressDoubt);
    },
  });
  const from = w.firstName(name);
  return (
    <Page
      title="Your note"
      sub={`${w.count(g.quantity, "bag")} of ${w.shortCoffee(c.name)} for ${g.to.trim()}`}
      home={again}
      footer={
        <Button onPress={() => void press()} busy={now !== "nothing"} testID="pay">
          {me || paying.chosen ? `Pay ${w.usd(total)}` : "Continue to payment"}
        </Button>
      }
    >
      <On field={field}>
        <Box
          bg={field.field}
          round={byOs(28, 24)}
          p={20}
          gap={20}
          spread="between"
          style={{ minHeight: 210 }}
        >
          <TextInput
            value={g.note}
            onChangeText={(note) => gift.set({ note: note.slice(0, LONGEST_NOTE) })}
            multiline
            autoFocus
            scrollEnabled={false}
            maxLength={LONGEST_NOTE}
            accessibilityLabel="Your note"
            placeholder="What should stand on the card?"
            placeholderTextColor={field.soft}
            selectionColor={field.ink}
            style={{
              color: field.ink,
              fontSize: 26,
              lineHeight: 33,
              padding: 0,
              minHeight: 100,
              textAlignVertical: "top",
              // The field has its own caret, and the page shows by its color what is typed in.
              ...({ outlineStyle: "none" } as object),
            }}
          />
          <T k="small" tone="soft">
            {`${from ? `From ${from}. ` : ""}On a card in the box, no prices.${g.note.length > LONGEST_NOTE - 50 ? ` ${g.note.length} of ${LONGEST_NOTE} letters.` : ""}`}
          </T>
        </Box>
      </On>
      {me ? null : (
        <Fields>
          <Field
            name="Your name"
            value={g.fromName}
            onChange={(fromName) => gift.set({ fromName })}
            autoComplete="name"
            textContentType="name"
            wrong={wrong.name}
          />
          <Field
            name="Your email"
            value={g.fromEmail}
            onChange={(fromEmail) => gift.set({ fromEmail })}
            inputMode="email"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            wrong={wrong.email}
          />
        </Fields>
      )}
      <Rows>
        <Row
          title="Pay with"
          end={paying.chosen ?? "Choose"}
          onPress={() => void paying.choose()}
          off={paying.state === "loading"}
        />
      </Rows>
      <T k="note" tone="soft" style={{ color: colors.soft }}>
        {[
          `${w.usd(bag.coffeeCents)} for the coffee, ${bag.shippingCents > 0 ? `${w.usd(bag.shippingCents)} for the box` : "the box is free"}, and tax.`,
          bag.discountCents > 0 ? `${w.usd(bag.discountCents)} off your first order here.` : null,
          "You can cancel until orders for its roast close.",
        ]
          .filter(Boolean)
          .join(" ")}
      </T>
    </Page>
  );
}
