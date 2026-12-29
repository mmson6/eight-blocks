import {
  type Bag,
  type BagWish,
  type CoffeePage,
  type EveryWeeks,
  getCoffee,
  listAddresses,
  lookAtRegular,
  type RegularOrderLook,
  type SavedAddress,
} from "@eightblocks/contracts";
import { ApiError } from "@eightblocks/phone/api/ask";
import { queries, useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CoffeeLine } from "@eightblocks/phone/kit/coffee";
import { Field, Fields } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Choices, Segments, Stepper } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { MOST_OF_ONE } from "../bag/bag";
import { onlyThis, useOneCoffee } from "../bag/checked";
import { usePick } from "../bag/pick";
import { useAddress } from "../checkout/address-pick";
import { useBuying } from "../checkout/buying";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { PayHost } from "../platform/pay";
import { dayInWords, RHYTHMS, roastsOn } from "./words";

const TITLE = "Send it regularly";
type Get = "pickup" | "shipping";

/** The same coffee again and again (App 7.3): how often, how many, and what it costs each time. Paying the first one begins it. */
export function StartRegularSheet() {
  const { shop, coffee } = useLocalSearchParams<{ shop: string; coffee: string }>();
  const here = useHere();
  const me = useMe();
  const page = useAsk(getCoffee, { params: { shop, coffee }, query: { near: here?.near } }, { keep: true });
  const saved = useAsk(listAddresses, {}, { when: Boolean(me) });
  const addresses = me ? saved.data?.addresses : [];
  return (
    <>
      {page.data && addresses && me !== undefined ? (
        <Start key={page.data.id} coffee={page.data} saved={addresses} />
      ) : (
        <Sheet title={TITLE} tall>
          <StillComing of={me ? [page, saved] : [page]} />
        </Sheet>
      )}
      <PayHost />
    </>
  );
}

interface Wants {
  readonly everyWeeks?: EveryWeeks;
  readonly get?: Get;
}

function Start({
  coffee: c,
  saved,
}: {
  readonly coffee: CoffeePage;
  readonly saved: readonly SavedAddress[];
}) {
  const router = useRouter();
  const pick = usePick(c);
  const [wants, setWants] = useState<Wants>({});
  // A bag that stands on the shelf now is there once. Only what is roasted comes again.
  const size = pick.size?.fromRoast ? pick.size : c.sizes.find((s) => s.fromRoast);
  const look = useAsk(
    lookAtRegular,
    { query: { variantId: size?.variantId ?? "", quantity: pick.quantity, get: "shipping", ...wants } },
    { when: Boolean(size), last: true, fresh: 15 },
  );
  const wish: BagWish | null = size
    ? {
        variantId: size.variantId,
        grind: (size.grinds.includes(pick.grind) ? pick.grind : size.grinds[0]) as BagWish["grind"],
        quantity: pick.quantity,
        from: "roast",
        saw: null,
      }
    : null;
  const get = look.data?.get ?? "shipping";
  const sums = useOneCoffee(look.data ? wish : null, c.shop.id, get);
  const isOver =
    !size || c.problem !== null || (look.error instanceof ApiError && look.error.code === "sold_out");
  if (isOver)
    return (
      <Sheet title={TITLE}>
        <CoffeeLine look={c.look} title={c.name} sub={c.shop.name} />
        <T k="body" tone="soft">
          No roast of this coffee takes orders often enough at the moment. Nothing has been charged.
        </T>
        <Button kind="soft" onPress={() => router.back()}>
          OK
        </Button>
      </Sheet>
    );
  if (!look.data || !sums.data || !wish)
    return (
      <Sheet title={TITLE} tall>
        <StillComing of={look.data ? [look, sums] : [look]} />
      </Sheet>
    );
  return (
    <Ready
      coffee={c}
      saved={saved}
      wish={wish}
      look={look.data}
      bag={sums.data}
      isOld={look.isPlaceholderData || sums.isPlaceholderData}
      pick={pick}
      onWant={(next) => setWants((was) => ({ ...was, ...next }))}
    />
  );
}

function Ready({
  coffee: c,
  saved,
  wish,
  look,
  bag: seen,
  isOld,
  pick,
  onWant,
}: {
  readonly coffee: CoffeePage;
  readonly saved: readonly SavedAddress[];
  readonly wish: BagWish;
  readonly look: RegularOrderLook;
  readonly bag: Bag;
  /** Something was changed, and the new amount is not here yet. */
  readonly isOld: boolean;
  readonly pick: ReturnType<typeof usePick>;
  readonly onWant: (next: Wants) => void;
}) {
  const go = useGo();
  const router = useRouter();
  const me = useMe() ?? null;
  const { get, today } = look;
  const address = useAddress({
    saved,
    typed: null,
    name: me?.name ?? "",
    region: c.shop.shipsTo[0] ?? "",
  });
  const [open, setOpen] = useState<"size" | "grind" | "get" | null>(
    me && get === "shipping" && saved.length === 0 ? "get" : null,
  );
  const [typedName, setTypedName] = useState("");
  const [wrong, setWrong] = useState<string | undefined>();
  const toggle = (what: typeof open) => () => setOpen(open === what ? null : what);
  const name = me?.name || typedName || (get === "shipping" ? address.now.body.recipient : "");

  const { bag, total, paying, now, press } = useBuying({
    wish: onlyThis(wish, c.shop.id, get),
    bag: seen,
    me,
    name,
    email: "",
    to: get === "shipping" ? { ...address.now.body, keep: !address.from } : null,
    usePoints: false,
    everyWeeks: look.everyWeeks,
    isComplete: () => {
      if (get === "shipping" && !address.take()) {
        feel.no();
        setOpen("get");
        return false;
      }
      setWrong(name.trim() ? undefined : "Type the name you will give at the counter.");
      if (!name.trim()) feel.no();
      return name.trim() !== "";
    },
    onMissed: (_, isSoldOut) => {
      void queries.invalidateQueries({ queryKey: [lookAtRegular.id] });
      askUser({
        title: isSoldOut ? "The last bag just went" : "Orders for this roast have closed",
        text: "Nothing was charged. We show you the next roast that fits.",
        buttons: [{ name: "OK", kind: "cancel" }],
      });
    },
    look: { name: "See the coffee", run: () => router.back() },
    from: paths.startRegular(c.shop.slug, c.slug),
    changeAddress: () => setOpen("get"),
    onDoubt: (error) => {
      setOpen("get");
      address.doubt(error);
    },
    ...(look.ways.includes("pickup") ? { pickUp: () => onWant({ get: "pickup" }) } : {}),
  });

  const offer = { ...look, quantity: wish.quantity };
  const days = [look.first.on, ...look.after];
  return (
    <Sheet
      title={TITLE}
      tall
      footer={
        me ? (
          <Button onPress={() => void press()} busy={now !== "nothing"} off={isOld} testID="start">
            {`Start and pay ${w.usd(total)}`}
          </Button>
        ) : (
          <Button onPress={() => go(paths.signin(String(paths.startRegular(c.shop.slug, c.slug))))}>
            Sign in to start
          </Button>
        )
      }
    >
      <CoffeeLine look={c.look} title={c.name} sub={roastsOn(c.shop.name, days)} />
      <Box gap={8}>
        <T k="small" tone="soft">
          How often
        </T>
        <Segments
          label="How often"
          options={look.rhythms.map((n) => ({ key: String(n), name: RHYTHMS[n] }))}
          value={String(look.everyWeeks)}
          onChange={(n) => onWant({ everyWeeks: Number(n) as EveryWeeks })}
        />
      </Box>
      <Rows>
        <Row
          title="How many"
          control={
            <Stepper
              value={pick.quantity}
              most={MOST_OF_ONE}
              onChange={(quantity) => pick.change({ quantity })}
              what={c.name}
            />
          }
        />
        {c.sizes.length > 1 ? (
          <Unfold title="Size" end={look.size} isOpen={open === "size"} onPress={toggle("size")}>
            <Choices
              label="Size"
              options={c.sizes
                .filter((s) => s.fromRoast)
                .map((s) => ({ key: s.variantId, name: `${s.label}, ${w.price(s.priceCents)}` }))}
              value={wish.variantId}
              onChange={(sizeId) => pick.change({ sizeId })}
            />
          </Unfold>
        ) : null}
        <Unfold
          title="Grind"
          end={w.sentence(w.grind(wish.grind))}
          isOpen={open === "grind"}
          onPress={(pick.size?.grinds.length ?? 0) > 1 ? toggle("grind") : undefined}
        >
          <Choices
            label="Grind"
            options={(pick.size?.grinds ?? []).map((g) => ({ key: g, name: w.sentence(w.grind(g)) }))}
            value={wish.grind}
            onChange={(grind) => pick.change({ grind })}
          />
        </Unfold>
        <Unfold
          title={get === "shipping" ? "Ship to" : "Pick up"}
          end={
            get === "pickup"
              ? w.shortShop(c.shop.name)
              : w.shorten(address.now.body.street.trim() || "Your address", 24)
          }
          isOpen={open === "get"}
          onPress={me || look.ways.length > 1 ? toggle("get") : undefined}
        >
          <Box gap={14}>
            {look.ways.length > 1 ? (
              <Segments
                label="How you get it"
                options={look.ways.map((g) => ({ key: g, name: g === "pickup" ? "Pick up" : "Ship home" }))}
                value={get}
                onChange={(next) => onWant({ get: next })}
              />
            ) : null}
            {me && get === "shipping" ? address.fields : null}
          </Box>
        </Unfold>
        {me ? (
          <Row
            title="Pay with"
            end={paying.chosen ?? "Add a card"}
            onPress={() => void paying.choose()}
            off={paying.state === "loading"}
            testID="pay-with"
          />
        ) : null}
      </Rows>
      {me && !me.name ? (
        <Fields>
          <Field
            name="Name"
            maxLength={100}
            value={typedName}
            onChange={(next) => {
              setTypedName(next);
              setWrong(undefined);
            }}
            autoComplete="name"
            textContentType="name"
            wrong={wrong}
          />
        </Fields>
      ) : null}
      <Box gap={6}>
        <T k="text" w={600}>
          {`First one roasts ${dayInWords(look.first.on, today)}. Then ${w.nextDays(look.after.slice(0, 2), today)}.`}
        </T>
        <T k="note" tone="soft">
          {`Now ${w.usd(total)} with tax${bag.discountCents > 0 ? `, and ${w.usd(bag.discountCents)} off your first order here` : ""}. After that ${w.eachTimeIs(offer)}: ${w.regularTerms(offer)}`}
        </T>
        {me ? null : (
          <T k="note" tone="soft">
            You sign in first, so you can skip or stop it whenever you like.
          </T>
        )}
      </Box>
    </Sheet>
  );
}
