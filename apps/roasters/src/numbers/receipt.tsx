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
import { ApiError, ask, sendFile } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CameraSign, CameraWords } from "@eightblocks/phone/kit/camera-page";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { type Camera, CameraPicture } from "@eightblocks/phone/platform/camera";
import { feel } from "@eightblocks/phone/platform/feel";
import { asJpeg, choosePhotos } from "@eightblocks/phone/platform/photo";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { Image } from "expo-image";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Choice, Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { sendReceiptLater } from "./receipts-later";

const ON_BLACK = { field: "#15171A", ink: "#FFFFFF", soft: "#D6D6D9" } as const;

/** A receipt from the camera, or one that waits for a yes (6.7, 6.8). */
export function ReceiptPage() {
  const { id: asked } = useLocalSearchParams<{ id?: string }>();
  const [id, setId] = useState<string | null>(asked ?? null);
  return id ? <Check key={id} id={id} onAgain={() => setId(null)} /> : <Take onSent={setId} />;
}

function Take({ onSent }: { readonly onSent: (id: string) => void }) {
  const { shop } = useShop();
  const insets = useSafeAreaInsets();
  const isWide = useShape() === "wide";
  const isOn = useIsFocused();
  const camera = useRef<Camera>(null);
  const close = useBack(paths.numbers);
  const [light, setLight] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [says, setSays] = useState<string | null>(null);
  const send = async (uri: string | null | undefined) => {
    if (!uri || isReading) return;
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
  const shoot = async () => {
    feel.tick();
    await send(await camera.current?.take());
  };
  return (
    <View style={{ flex: 1, flexDirection: isWide ? "row" : "column", backgroundColor: ON_BLACK.field }}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>
        <CameraPicture
          camera={camera}
          on={isOn && !isReading}
          light={light}
          reads={false}
          blocked={
            <Box flex at="center" spread="center" gap={12} px={28}>
              <CameraWords
                title="The camera is off for Eight Blocks."
                sub="Turn it on in the settings, or choose a photo."
              />
              <Button kind="white" narrow onPress={() => void Linking.openSettings()}>
                Open the settings
              </Button>
            </Box>
          }
        >
          <View />
        </CameraPicture>
        <Box
          row
          spread="between"
          px={16}
          style={{ position: "absolute", left: 0, right: 0, top: insets.top + 6 }}
        >
          <CameraSign icon="close" label="Close" onPress={close} />
          <CameraSign
            icon="light"
            label={light ? "Light off" : "Light"}
            on={light}
            onPress={() => setLight(!light)}
          />
        </Box>
      </View>
      <Box
        gap={22}
        px={24}
        spread="between"
        style={{
          width: isWide ? 380 : "100%",
          paddingTop: isWide ? insets.top + 60 : 20,
          paddingBottom: Math.max(insets.bottom, 14) + 14,
        }}
      >
        <CameraWords
          title="Put the whole receipt in the picture."
          sub={says ?? "We read the name, the day and the amount."}
        />
        <On field={ON_BLACK}>
          <Box gap={22} style={{ alignSelf: "center", width: "100%", maxWidth: 460 }}>
            <Press
              label="Take the picture"
              off={isReading}
              onPress={() => void shoot()}
              round={44}
              style={{
                width: 84,
                height: 84,
                alignSelf: "center",
                borderRadius: 42,
                borderWidth: 5,
                borderColor: "#FFFFFF",
                padding: 5,
                opacity: isReading ? 0.4 : 1,
              }}
            >
              <View style={{ flex: 1, borderRadius: 40, backgroundColor: "#FFFFFF" }} />
            </Press>
            <Box row gap={10}>
              <Button
                kind="pale"
                icon="photo"
                flex
                off={isReading}
                onPress={() => void choosePhotos(1).then(([uri]) => send(uri))}
              >
                Your pictures
              </Button>
              <Button kind="pale" icon="pen" flex to={paths.web("/costs/add")}>
                Type it
              </Button>
            </Box>
          </Box>
        </On>
      </Box>
    </View>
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
  const page = (
    <Page
      leave={picture ? "none" : "close"}
      onLeave={back}
      home={paths.costs()}
      gap={14}
      wide={Boolean(picture)}
    >
      <Loaded of={of} needs="This receipt">
        {(receipt) => <Form receipt={receipt} onAgain={onAgain} />}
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
      </View>
      <View style={{ flex: 1 }}>{page}</View>
    </View>
  );
}

function Form({ receipt: r, onAgain }: { readonly receipt: Receipt; readonly onAgain: () => void }) {
  const { shop, work, leads } = useShop();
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
  if (r.status !== "waiting" || !leads)
    return (
      <>
        {small}
        <T k="h1">{r.status === "not_a_cost" ? "No cost of the shop." : (r.paidTo ?? "A receipt")}</T>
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
      </>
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
    <>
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
      <Wrong>{wrong}</Wrong>
      <Box gap={10} pt={4}>
        <Button large busy={busy} off={!cents || !kind || !paidTo.trim()} onPress={() => void save()}>
          Yes, save it
        </Button>
        <Button kind="soft" busy={busy} onPress={() => void isNone()}>
          Not a shop expense
        </Button>
        {r.cameBy === "photo" ? (
          <Button kind="plain" onPress={onAgain}>
            Take it again
          </Button>
        ) : null}
        <T k="note" tone="soft" center>
          {`We keep the picture for seven years, for the tax office.${work.role === "owner" ? "" : " The owner sees it, too."}`}
        </T>
      </Box>
    </>
  );
}
