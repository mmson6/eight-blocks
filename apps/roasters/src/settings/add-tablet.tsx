import { addShopDevice, getAskingDevice, listShopDevices } from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGoInstead } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { type Camera, CameraPicture } from "@eightblocks/phone/platform/camera";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { tabletCode } from "./tablet-code";

const LENGTH = 6;
const codeIn = (typed: string): string =>
  typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, LENGTH);

/** Without a signal nobody knows whether the code still counts, and then the page says that. */
const isOver = (error: unknown): boolean => error instanceof ApiError && error.code === "code_ended";

/** A tablet shows a code, and whoever leads the shop lets it in with their own phone (8.14). */
export function AddTabletPage() {
  const { code = "" } = useLocalSearchParams<{ code?: string }>();
  const [found, setFound] = useState<string | null>(codeIn(code).length === LENGTH ? codeIn(code) : null);
  const { can } = useShop();
  if (!can.manager) return <NotYou />;
  return found ? <LetItIn code={found} onOther={() => setFound(null)} /> : <Find onFound={setFound} />;
}

/** Its camera has read the code of the new one, and this tablet belongs to the shop. Or somebody of the staff was the first to try. */
function NotYou() {
  const isShops = useTablet() !== null;
  return (
    <Page title="Only an owner or a manager adds a tablet." leave="close" home={paths.today} gap={16}>
      <T k="body" tone="soft">
        {`They hold their own phone in front of the code, and say yes there. ${isShops ? "Or they press “It is me” here first." : "Call one of them."}`}
      </T>
      {isShops ? (
        <Button large to={paths.itsMe}>
          It is me
        </Button>
      ) : null}
    </Page>
  );
}

function Find({ onFound }: { readonly onFound: (code: string) => void }) {
  const camera = useRef<Camera>(null);
  const isOn = useIsFocused();
  const [typed, setTyped] = useState("");
  const [isStrange, setIsStrange] = useState(false);
  const seen = (text: string) => {
    const code = tabletCode(text);
    setIsStrange(code === null);
    if (code) {
      feel.done();
      onFound(code);
    }
  };
  return (
    <Page
      title="Add a tablet"
      leave="close"
      home={paths.shopAt("tablets")}
      gap={16}
      footer={
        <Button large off={typed.length !== LENGTH} onPress={() => onFound(typed)}>
          Go on
        </Button>
      }
    >
      <T k="body" tone="soft">
        Get “Eight Blocks for Roasters” on it, open it and tap “The shop’s”. It shows a code: hold your phone
        in front of it.
      </T>
      <View style={{ height: 300, borderRadius: CARD_ROUND, overflow: "hidden", backgroundColor: "#0D0E10" }}>
        <CameraPicture
          camera={camera}
          on={isOn}
          light={false}
          reads={false}
          onCode={seen}
          blocked={
            <Box flex at="center" spread="center" gap={12} px={24}>
              <T k="body" color="#FFFFFF" center>
                The camera is off for this app. Type the code instead.
              </T>
              <Button kind="onPicture" small narrow onPress={() => void Linking.openSettings()}>
                Open the settings
              </Button>
            </Box>
          }
        >
          <Box flex at="center" spread="center">
            <View
              style={{ width: 190, height: 190, borderRadius: 36, borderWidth: 4, borderColor: "#FFFFFF" }}
            />
          </Box>
        </CameraPicture>
      </View>
      {isStrange ? (
        <T k="small" tone="soft">
          That is another code. The one of a new tablet is on its own screen.
        </T>
      ) : null}
      <Fields>
        <Field
          name="Or type the code"
          value={typed}
          onChange={(text) => setTyped(codeIn(text))}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          placeholder="K7M2QX"
          maxLength={LENGTH + 2}
        />
      </Fields>
    </Page>
  );
}

function LetItIn({ code, onOther }: { readonly code: string; readonly onOther: () => void }) {
  const { shop, work } = useShop();
  const back = useBack(paths.shopAt("tablets"));
  const instead = useGoInstead();
  const { busy, wrong, run } = usePersonPress();
  const of = useAsk(getAskingDevice, { params: { shop, code } }, { fresh: 0 });
  const d = of.data;
  const what = d ? d.model.trim() || (d.kind === "tablet" ? "tablet" : "phone") : "";
  if (isOver(of.error))
    return (
      <Page title="This code does not work anymore." leave="close" home={paths.shopAt("tablets")}>
        <T k="body" tone="soft">
          It counts for a few minutes. The tablet shows a new one: please scan or type that.
        </T>
        <Button onPress={onOther}>Try again</Button>
      </Page>
    );
  if (!d)
    return (
      <Page title="One moment" leave="close" home={paths.shopAt("tablets")}>
        <StillComing of={[of]} />
      </Page>
    );
  const add = () =>
    run(
      async () => {
        await ask(addShopDevice, { params: { shop }, body: { code } });
        await renew(listShopDevices);
        feel.done();
        say(`The ${what} belongs to ${w.shortShop(work.name)} now.`);
        instead(paths.shopAt("tablets"));
      },
      (error) => (isOver(error) ? "This code does not work anymore. The tablet shows a new one." : null),
    );
  return (
    <Page
      leave="close"
      home={paths.shopAt("tablets")}
      gap={14}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={() => void add()}>
            Yes, add it
          </Button>
          <Button kind="plain" onPress={back}>
            No
          </Button>
        </>
      }
    >
      <Tile icon={d.kind === "phone" ? "phone" : "tablet"} shade="blue" size={72} />
      <T k="h1">{`Add this ${what} to ${w.shortShop(work.name)}?`}</T>
      <T k="body" tone="soft">
        It works as staff: no amounts, no prices, no numbers. You can sign it out from here at any time.
      </T>
      <T k="body" tone="soft">
        Next, it asks where it will be.
      </T>
    </Page>
  );
}
