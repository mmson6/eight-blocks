import {
  type AnswerOf,
  attachReceipt,
  type CostKind,
  getCosts,
  getReceipt,
  getWeekSoFar,
  receiptIsNoCost,
  saveCost,
} from "@eightblocks/contracts";
import { KEEP_RECEIPTS_YEARS } from "@eightblocks/core/live";
import { ApiError, ask, sendFile } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { CameraSign } from "@eightblocks/phone/kit/camera-page";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import { asJpeg } from "@eightblocks/phone/platform/photo";
import { forgetTypedAt, useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { type ComponentProps, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClockLine } from "../kit/clock-line";
import { Choice, Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { TakePicture } from "../kit/take-picture";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { sendReceiptLater } from "./receipts-later";

/** A receipt from the camera, or one that waits for a yes (6.7, 6.8). */
export function ReceiptPage() {
  const { id: asked } = useLocalSearchParams<{ id?: string }>();
  const [id, setId] = useState<string | null>(asked ?? null);
  return id ? <Check key={id} id={id} onAgain={() => setId(null)} /> : <Take onSent={setId} />;
}

function Take({ onSent }: { readonly onSent: (id: string) => void }) {
  const { shop } = useShop();
  const close = useBack(paths.numbers);
  const [isReading, setIsReading] = useState(false);
  const [says, setSays] = useState<string | null>(null);
  const send = async (uri: string) => {
    setIsReading(true);
    setSays("One moment. We read it.");
    const bytes = await asJpeg(uri).catch(() => null);
    try {
      if (!bytes) throw new ApiError("invalid_request", 0);
      const { id } = await sendFile<{ id: string }>(
        `/v1/roaster/${shop}/numbers/receipts`,
        bytes,
        "image/jpeg",
      );
      onSent(id);
    } catch (error) {
      // Nobody answers: the picture stays here, and goes out by itself.
      const isSilent = error instanceof ApiError && error.status === 0;
      if (bytes && isSilent && (await sendReceiptLater(shop, bytes))) {
        feel.done();
        say("There is no signal. The picture stays here, and goes out by itself.");
        return close();
      }
      setIsReading(false);
      setSays(
        error instanceof ApiError && error.code === "invalid_request"
          ? "We cannot read this file. Try another photo."
          : "It did not get through. Try once more, or type it on the website.",
      );
    }
  };
  return (
    <TakePicture
      title="Put the whole receipt in the picture."
      sub={says ?? "We read the name, the day and the amount."}
      isReading={isReading}
      home={paths.numbers}
      onTaken={send}
      orElse="Turn it on in the settings, or choose a photo."
      type={{ to: paths.web("/costs/add") }}
    />
  );
}

type Receipt = AnswerOf<typeof getReceipt>;
const KINDS = Object.keys(w.COSTS).filter((k) => k !== "fees" && k !== "postage_own") as readonly CostKind[];

function Check({ id, onAgain }: { readonly id: string; readonly onAgain: () => void }) {
  const { shop } = useShop();
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const isWide = useShape() === "wide";
  const back = useBack(paths.costs());
  const of = useAsk(getReceipt, { params: { shop, id } }, { fresh: 5 });
  const r = of.data;
  const picture = r && !r.isPdf && isWide;
  const frame: Frame = {
    leave: picture ? "none" : "close",
    onLeave: back,
    home: paths.costs(),
    gap: 14,
    wide: Boolean(picture),
  };
  const page = r ? (
    <Form receipt={r} onAgain={onAgain} frame={frame} />
  ) : (
    <Page {...frame}>
      <Loaded of={of} needs="This receipt">
        {() => null}
      </Loaded>
    </Page>
  );
  if (!picture) return page;
  return (
    <View style={{ flex: 1, flexDirection: "row" }}>
      <View style={{ flex: 0.82, backgroundColor: c.now }}>
        <Image
          source={r.url}
          contentFit="contain"
          accessibilityLabel="The receipt"
          style={{ position: "absolute", top: insets.top + 74, left: 20, right: 20, bottom: 40 }}
        />
        <View style={{ position: "absolute", left: 20, top: insets.top + 14 }}>
          <CameraSign icon="close" label="Close" onPress={back} />
        </View>
        <ClockLine ground={c.now} />
      </View>
      <View style={{ flex: 1 }}>{page}</View>
    </View>
  );
}

type Frame = Pick<ComponentProps<typeof Page>, "leave" | "onLeave" | "home" | "gap" | "wide">;

function Form({
  receipt: r,
  onAgain,
  frame,
}: {
  readonly receipt: Receipt;
  readonly onAgain: () => void;
  readonly frame: Frame;
}) {
  const { shop, work, can } = useShop();
  const isPhone = useShape() === "phone";
  const back = useBack(paths.costs());
  const { busy, wrong, run } = usePress();
  const [paidTo, setPaidTo] = useTyped(`receipt/${r.id}/who`, r.paidTo ?? r.from ?? "");
  const [amount, setAmount] = useTyped(
    `receipt/${r.id}/cents`,
    r.cents === null ? "" : w.centsInField(r.cents),
  );
  const [kind, setKind] = useTyped<CostKind | null>(`receipt/${r.id}/kind`, r.category);
  const [isOpen, setIsOpen] = useState(r.category === null);
  const cents = w.centsTyped(amount);
  const params = { shop, id: r.id };
  const done = async (says: string) => {
    forgetTypedAt(`receipt/${r.id}/`);
    await renew(getCosts, getReceipt, getWeekSoFar);
    feel.done();
    say(says);
    back();
  };
  const small =
    isPhone && !r.isPdf ? (
      <Image
        source={r.url}
        contentFit="cover"
        contentPosition="top"
        accessibilityLabel="The receipt"
        style={{ width: "100%", height: 190, borderRadius: 20 }}
      />
    ) : null;
  if (r.state.is !== "waiting" || !can.manager)
    return (
      <Page {...frame}>
        {small}
        <T k="h1">{r.state.is === "not_a_cost" ? "No cost of the shop." : (r.paidTo ?? "A receipt")}</T>
        <T k="body" tone="soft">
          {[r.cents === null ? null : w.usd(r.cents), w.longDay(r.paidOn ?? r.on)].filter(Boolean).join(", ")}
        </T>
        <Rows inset={62}>
          <Row
            title="Everything about it"
            sub="On the website"
            picture={<Tile icon="globe" />}
            to={paths.web(`/costs/receipts/${r.id}`)}
          />
        </Rows>
      </Page>
    );
  const save = () =>
    run(async (key) => {
      if (!cents || !kind) return;
      await ask(
        saveCost,
        {
          params: { shop },
          body: {
            id: null,
            paidOn: r.paidOn ?? r.on,
            paidTo: paidTo.trim(),
            category: kind,
            cents,
            note: null,
            lastsYears: null,
            regularId: null,
            receiptId: r.id,
          },
        },
        { key },
      );
      await done(`${w.usd(cents)} for ${w.costName(kind).toLowerCase()}. Thank you.`);
    });
  const isSame = () =>
    run(async () => {
      if (!r.match) return;
      await ask(attachReceipt, { params, body: { costId: r.match.id } });
      await done("The receipt is with its payment now.");
    });
  const isNone = () =>
    run(async () => {
      await ask(receiptIsNoCost, { params });
      await done("It is no cost of the shop. The picture is gone.");
    });
  const title = !r.wasRead
    ? "We could not read it."
    : !r.isReceipt
      ? "Is this a receipt?"
      : r.foreign
        ? "It is not in dollars."
        : "Is that right?";
  return (
    <Page
      {...frame}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={!cents || !kind || !paidTo.trim()} onPress={() => void save()}>
            Yes, save it
          </Button>
          <Button kind="plain" busy={busy} onPress={() => void isNone()}>
            Not a shop expense
          </Button>
        </>
      }
    >
      {small}
      <T k="h1">{title}</T>
      <T k="body" tone="soft">
        {r.foreign
          ? `The paper is in ${r.foreign.currency}. Type how many dollars left your bank.`
          : r.wasRead
            ? `${w.longDay(r.paidOn ?? r.on)}. A computer read it, so look at the amount.`
            : "Type what stands on it. The picture stays with it."}
      </T>
      {r.match ? (
        <Hint
          icon="check"
          end={
            <Button kind="soft" small narrow busy={busy} onPress={() => void isSame()}>
              The same
            </Button>
          }
        >
          {`It looks like ${w.usd(r.match.cents)} to ${r.match.paidTo} on ${w.monthDay(r.match.on)}, which stands there already.`}
        </Hint>
      ) : null}
      <Fields>
        <Field name="Paid to" value={paidTo} onChange={setPaidTo} maxLength={120} />
        <Field
          name="Amount"
          value={amount}
          onChange={setAmount}
          keyboardType="decimal-pad"
          placeholder="131.50"
          maxLength={10}
        />
      </Fields>
      {r.orCents !== null && r.cents !== r.orCents ? (
        <Button kind="plain" onPress={() => setAmount(w.centsInField(r.orCents ?? 0))}>
          {`Or is it ${w.usd(r.orCents)}?`}
        </Button>
      ) : null}
      <Rows title="What was it for?" inset={56}>
        {kind && !isOpen ? (
          <>
            <Row
              title={w.costName(kind)}
              {...(r.category === kind ? { sub: "As far as we can tell" } : {})}
              on
              unmarked
              picture={<Choice on />}
              onPress={() => setIsOpen(true)}
            />
            <Row
              title="Something else"
              unmarked
              picture={<Choice on={false} />}
              onPress={() => setIsOpen(true)}
            />
          </>
        ) : (
          KINDS.map((k) => (
            <Row
              key={k}
              title={w.costName(k)}
              on={kind === k}
              unmarked
              picture={<Choice on={kind === k} />}
              onPress={() => {
                feel.tick();
                setKind(k);
                setIsOpen(false);
              }}
            />
          ))
        )}
      </Rows>
      {r.green.length > 0 ? (
        <Hint icon="bean">
          {`It lists green coffee: ${w.list(r.green.map((g) => `${g.pounds} lb of ${g.name}`))}. Say under “Green arrived” that it is here, and we count with it.`}
        </Hint>
      ) : null}
      {r.cameBy === "photo" ? (
        <Button kind="plain" onPress={onAgain}>
          Take it again
        </Button>
      ) : null}
      <T k="note" tone="soft" center>
        {`We keep the picture for ${w.numberWord(KEEP_RECEIPTS_YEARS)} years, for the tax office.${work.can.owner ? "" : " The owner sees it, too."}`}
      </T>
    </Page>
  );
}
