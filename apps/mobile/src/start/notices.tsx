import { BigSign } from "@eightblocks/phone/kit/big-sign";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Page } from "@eightblocks/phone/kit/page";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { keep } from "@eightblocks/phone/platform/kept-value";
import { askForNotices } from "@eightblocks/phone/platform/notices";
import { useRouter } from "expo-router";
import { OwnBag, type OwnBagName } from "../kit/own-bags";
import { paths } from "../paths";

/** "Know the moment it is ready." (App 1.12): what we would send, before the phone asks. It asks only once. */
export function StartNoticesScreen() {
  const router = useRouter();
  const leave = () => {
    keep("welcomed", true);
    router.dismissTo(paths.today);
  };
  const yes = async () => {
    keep("notices_asked", true);
    // Nobody is signed in yet. The app tells our server about this phone as soon as somebody is.
    await askForNotices();
    leave();
  };
  return (
    <Page
      home={paths.startMatches}
      footer={
        <>
          <Button onPress={() => void yes()}>Turn on notifications</Button>
          <Button kind="plain" onPress={leave}>
            Not now
          </Button>
        </>
      }
    >
      <NoticeReasons />
    </Page>
  );
}

export function NoticeReasons() {
  return (
    <>
      <Box gap={18} pt={byOs(20, 4)}>
        <BigSign icon="bell" />
        <T k="h1">Know the moment it is ready.</T>
        <T k="body" tone="soft">
          We tell you when your coffee roasts, when it is ready, and when it is about to run out. Nothing
          else, unless you ask.
        </T>
      </Box>
      <Box gap={10}>
        <Example of="guji" title="Just roasted" says="Your Guji is ready Wednesday from 10:00 am." />
        <Example of="guji" title="Ready to pick up" says="Blue Door is open until 3:00 pm." />
        <Example of="pink" title="Runs out Sunday" says="Cedar & Sons roasts it Friday." />
      </Box>
    </>
  );
}

function Example({
  of,
  title,
  says,
}: {
  readonly of: OwnBagName;
  readonly title: string;
  readonly says: string;
}) {
  const { c } = useLook();
  return (
    <Box row gap={12} p={14} bg={c.card} round={CARD_ROUND}>
      <Box
        w={44}
        h={44}
        round={12}
        at="center"
        spread="center"
        bg={fieldOf(of === "pink" ? "raspberry" : "peach").field}
        style={{ overflow: "hidden" }}
      >
        <OwnBag of={of} height={38} />
      </Box>
      <Box flex>
        <T w={600}>{title}</T>
        <T k="small" tone="soft">
          {says}
        </T>
      </Box>
    </Box>
  );
}
