import { useRouter } from "expo-router";
import { BigSign } from "../kit/big-sign";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { OwnBag, type OwnBagName } from "../kit/own-bags";
import { Page } from "../kit/page";
import { CARD_ROUND } from "../kit/rows";
import { T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { paths } from "../paths";
import { keep } from "../platform/kept-value";
import { askForNotices } from "../platform/notices";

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
        <Example of="guji" title="Roasted this morning" says="Your Guji is ready tomorrow from 10:00 am." />
        <Example of="guji" title="Ready to pick up" says="Blue Door is open until 3:00 pm." />
        <Example of="pink" title="Runs out Sunday" says="Cedar & Sons roasts it tomorrow." />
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
