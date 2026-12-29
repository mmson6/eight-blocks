import {
  changeRegular,
  type EveryWeeks,
  getRegularChoices,
  listAddresses,
  lookAtRegularChange,
  type RegularChoices,
  type RegularOrderPage,
  type RegularWish,
  type SavedAddress,
  saveAddress,
} from "@eightblocks/contracts";
import { ApiError, ask, wentWrong } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo, useGoInstead } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Choices, Segments, Stepper } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useWrongs } from "@eightblocks/phone/kit/wrongs";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { MOST_OF_ONE } from "../bag/bag";
import { AddressForm } from "../checkout/address-form";
import { addressDoubt } from "../checkout/doubt-sheet";
import {
  asInput,
  checkout,
  inOneLine,
  missingInAddress,
  noAddress,
  type TypedAddress,
} from "../checkout/state";
import { paths } from "../paths";
import { renewRegulars, useRegular } from "./use-regular";
import { firstWish, fitting, isSame, whyNot } from "./wish";
import { coffeeSays, nextTurn, RHYTHMS } from "./words";

/** Another coffee, grind, number, rhythm or way (App 7.7 and 7.10). The amount on the button is the one that is charged. */
export function RegularChangeSheet() {
  const { id = "", coffee } = useLocalSearchParams<{ id: string; coffee?: string }>();
  const page = useRegular(id);
  const choices = useAsk(getRegularChoices, { params: { id } }, { fresh: 30 });
  const saved = useAsk(listAddresses, {});
  if (!page.data || !choices.data || !saved.data)
    return (
      <Sheet title="Change" tall>
        <StillComing of={[page, choices, saved]} />
      </Sheet>
    );
  return (
    <Change
      order={page.data}
      choices={choices.data}
      saved={saved.data.addresses}
      {...(coffee ? { coffee } : {})}
    />
  );
}

function Change({
  order: o,
  choices,
  saved,
  coffee: picked,
}: {
  readonly order: RegularOrderPage;
  readonly choices: RegularChoices;
  readonly saved: readonly SavedAddress[];
  readonly coffee?: string;
}) {
  const router = useRouter();
  const goInstead = useGoInstead();
  const { busy, wrong, run, say: setWrong } = usePress();
  const [wish, setWish] = useState(() => firstWish(o, choices, saved[0]?.id ?? null, picked));
  const [open, setOpen] = useState<"coffee" | "size" | "grind" | "get" | null>(null);
  const [changedTo, setChangedTo] = useState<{ readonly of: RegularWish; readonly cents: number } | null>(
    null,
  );
  const noAddress = wish.get === "shipping" && wish.addressId === null;
  const look = useAsk(
    lookAtRegularChange,
    { params: { id: o.id }, body: wish },
    { when: !noAddress, last: true, fresh: 15 },
  );
  const coffee = choices.coffees.find((c) => c.sizes.some((s) => s.variantId === wish.variantId));
  const size = coffee?.sizes.find((s) => s.variantId === wish.variantId);
  if (!coffee || !size)
    return (
      <Sheet title="Change">
        <T k="body" tone="soft">
          {`${w.shortShop(o.coffee.shop.name)} has no coffee for this right now. Nothing is charged while there is none.`}
        </T>
        <Button kind="soft" onPress={() => router.back()}>
          OK
        </Button>
      </Sheet>
    );
  const change = (next: Partial<RegularWish>) => {
    setWrong(null);
    setWish((was) => ({ ...was, ...next }));
  };
  const toggle = (what: typeof open) => () => setOpen(open === what ? null : what);
  const now = firstWish(o, { ...choices, coffees: [coffee] }, null);
  const isNothing = coffee.id === o.coffee.id && isSame(wish, now) && !o.paused;
  const isKnown = !noAddress && !look.isError && !look.isPlaceholderData && look.data !== undefined;
  const each = changedTo?.of === wish ? changedTo.cents : isKnown ? look.data.eachCents : null;
  const next = nextTurn(o);

  const save = async () => {
    if (each === null) return;
    let bank = "nothing";
    const isDone = await run(
      async () => {
        ({ bank } = await ask(changeRegular, { params: { id: o.id }, body: { ...wish, eachCents: each } }));
        await renewRegulars();
      },
      (error) => {
        if (error.code !== "total_changed") return whyNot(error);
        const cents = Number(error.details.eachCents ?? 0);
        setChangedTo({ of: wish, cents });
        return `The price changed a moment ago. It is ${w.usd(cents)} each time now. Press once more if that is fine.`;
      },
    );
    if (!isDone) return;
    if (bank === "card_failed") return goInstead(paths.regularCard(o.id));
    feel.done();
    router.back();
    say(next ? `Saved, from the roast on ${w.day(next.on, o.today)}` : "Saved");
  };

  const lookWrong =
    !noAddress && look.isError
      ? (look.error instanceof ApiError && whyNot(look.error)) || wentWrong(look.error)
      : null;
  return (
    <Sheet
      title="Change"
      tall
      footer={
        <>
          <Wrong>{wrong ?? lookWrong}</Wrong>
          <Button onPress={() => void save()} busy={busy} off={each === null || isNothing} testID="save">
            {each === null || isNothing ? "Save" : `Save, ${w.usd(each)} each time`}
          </Button>
        </>
      }
    >
      <Box gap={8}>
        <T k="small" tone="soft">
          How often
        </T>
        <Segments
          label="How often"
          options={coffee.rhythms.map((n) => ({ key: String(n), name: RHYTHMS[n] }))}
          value={String(wish.everyWeeks)}
          onChange={(n) => change({ everyWeeks: Number(n) as EveryWeeks })}
        />
      </Box>
      <Rows>
        <Unfold
          title="Coffee"
          end={w.shortCoffee(coffee.name)}
          isOpen={open === "coffee"}
          onPress={choices.coffees.length > 1 ? toggle("coffee") : undefined}
          flush
        >
          <Box pb={6}>
            {choices.coffees.map((c) => (
              <Row
                key={c.id}
                picture={<Thumb look={c.look} size={40} />}
                title={c.name}
                sub={coffeeSays(c)}
                on={c.id === coffee.id}
                onPress={() => {
                  feel.tick();
                  setWrong(null);
                  setWish((was) => fitting(c, was, size.label));
                  setOpen(null);
                }}
              />
            ))}
          </Box>
        </Unfold>
        {coffee.sizes.length > 1 ? (
          <Unfold title="Size" end={size.label} isOpen={open === "size"} onPress={toggle("size")}>
            <Choices
              label="Size"
              options={coffee.sizes.map((s) => ({
                key: s.variantId,
                name: `${s.label}, ${w.price(s.priceCents)}`,
              }))}
              value={size.variantId}
              onChange={(variantId) => {
                const to = coffee.sizes.find((s) => s.variantId === variantId);
                change({
                  variantId,
                  grind: to?.grinds.includes(wish.grind) ? wish.grind : (to?.grinds[0] ?? wish.grind),
                });
              }}
            />
          </Unfold>
        ) : null}
        <Unfold
          title="Grind"
          end={w.sentence(w.grind(wish.grind))}
          isOpen={open === "grind"}
          onPress={size.grinds.length > 1 ? toggle("grind") : undefined}
        >
          <Choices
            label="Grind"
            options={size.grinds.map((g) => ({ key: g, name: w.sentence(w.grind(g)) }))}
            value={wish.grind}
            onChange={(grind) => change({ grind })}
          />
        </Unfold>
        <Row
          title="How many"
          control={
            <Stepper
              value={wish.quantity}
              most={MOST_OF_ONE}
              onChange={(quantity) => change({ quantity })}
              what={coffee.name}
            />
          }
        />
        <HowItComes
          order={o}
          ways={choices.ways}
          saved={saved}
          wish={wish}
          isOpen={open === "get" || noAddress}
          onPress={toggle("get")}
          onChange={change}
        />
      </Rows>
      <T k="note" tone="soft">
        {[
          next ? `It counts from the roast on ${w.day(next.on, o.today)}.` : null,
          "You can skip, change or stop it until orders for a roast close.",
        ]
          .filter(Boolean)
          .join(" ")}
      </T>
    </Sheet>
  );
}

/** Pick up or ship, and where to. A new address is kept first: a regular order goes to one that they keep. */
function HowItComes({
  order: o,
  ways,
  saved,
  wish,
  isOpen,
  onPress,
  onChange,
}: {
  readonly order: RegularOrderPage;
  readonly ways: RegularChoices["ways"];
  readonly saved: readonly SavedAddress[];
  readonly wish: RegularWish;
  readonly isOpen: boolean;
  readonly onPress: () => void;
  readonly onChange: (next: Partial<RegularWish>) => void;
}) {
  const go = useGo();
  const me = useMe();
  const { busy, wrong, run } = usePress();
  const [isNew, setNew] = useState(saved.length === 0);
  const [typed, setTyped] = useState<TypedAddress>(noAddress(saved[0]?.region ?? o.address?.region ?? ""));
  const [name, setName] = useState(me?.name ?? "");
  const { wrong: gaps, setWrong: setGaps, clear } = useWrongs();
  const to = saved.find((a) => a.id === wish.addressId);

  const keep = (address: TypedAddress, overruled: boolean) =>
    run(
      async () => {
        const { id } = await ask(saveAddress, {
          body: { ...asInput(address, name), id: null, isDefault: false, overruled },
        });
        await renew(listAddresses);
        setNew(false);
        onChange({ addressId: id });
      },
      (error) => {
        if (error.code !== "address_unclear") return null;
        const spelled = (error.details.spelled as TypedAddress | undefined) ?? null;
        checkout.set({ address });
        addressDoubt.set({
          says: String(error.details.says ?? ""),
          spelled,
          answer: (what) => {
            addressDoubt.set({ answer: null });
            checkout.set({ address: null });
            const next = what === "take" && spelled ? { ...spelled, unit: spelled.unit ?? "" } : address;
            setTyped(next);
            void keep(next, what === "use");
          },
        });
        go(paths.addressDoubt);
        return " ";
      },
    );
  const use = () => {
    const lacks = {
      ...(name.trim() ? {} : { recipient: "Type the name for the box." }),
      ...missingInAddress(typed),
    };
    setGaps(lacks);
    if (Object.keys(lacks).length > 0) return feel.no();
    void keep(typed, false);
  };
  return (
    <Unfold
      title={wish.get === "shipping" ? "Ship to" : "Pick up"}
      end={
        wish.get === "pickup" ? w.shortShop(o.coffee.shop.name) : w.shorten(to?.street ?? "Your address", 24)
      }
      isOpen={isOpen}
      onPress={onPress}
      flush
    >
      <Box gap={4} pb={14}>
        {ways.length > 1 ? (
          <Box px={14} pb={6}>
            <Segments
              label="How you get it"
              options={ways.map((g) => ({ key: g, name: g === "pickup" ? "Pick up" : "Ship home" }))}
              value={wish.get}
              onChange={(get) => onChange({ get, addressId: wish.addressId ?? saved[0]?.id ?? null })}
            />
          </Box>
        ) : null}
        {wish.get === "shipping" ? (
          <>
            {saved.map((a) => (
              <Row
                key={a.id}
                title={a.recipient}
                sub={inOneLine(a)}
                on={!isNew && a.id === wish.addressId}
                onPress={() => {
                  feel.tick();
                  setNew(false);
                  onChange({ addressId: a.id });
                }}
              />
            ))}
            {saved.length > 0 ? (
              <Row
                title="Another address"
                on={isNew}
                onPress={() => {
                  feel.tick();
                  setNew(true);
                }}
              />
            ) : null}
            {isNew ? (
              <Box px={14} pt={8} gap={12}>
                <AddressForm
                  value={typed}
                  onChange={(next, part) => {
                    setTyped(next);
                    clear(part);
                  }}
                  wrong={gaps}
                  recipient={name}
                  onRecipient={(next) => {
                    setName(next);
                    clear("recipient");
                  }}
                />
                <Wrong>{wrong?.trim()}</Wrong>
                <Button kind="soft" onPress={use} busy={busy}>
                  Use this address
                </Button>
              </Box>
            ) : null}
          </>
        ) : null}
      </Box>
    </Unfold>
  );
}
