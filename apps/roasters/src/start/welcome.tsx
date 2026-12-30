import { AppleButton } from "@eightblocks/phone/kit/apple-button";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Instead } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Logo } from "@eightblocks/phone/kit/logo";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { Signs } from "@eightblocks/phone/kit/signs";
import { On, T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { keptValue } from "@eightblocks/phone/platform/kept-value";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { Agrees, Beans, StartFrame, WHITE } from "./frame";
import { useWays, WAY_NAMES } from "./ways";

/** The first page (1.1, 12.1). A tablet asks first whose it is: most of them belong to the shop. */
export function WelcomePage() {
  const me = useMe();
  const shape = useShape();
  if (me) return <Instead to={paths.today} />;
  return shape === "phone" ? <OnPhone /> : <OnTablet />;
}

function OnPhone() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { ways, goWith, withKey, busy, wrong } = useWays();
  const was = keptValue<{ email: string }>("was_in");
  return (
    <On field={{ field: "#1A1410", ink: WHITE, soft: "#E9E3DC" }}>
      <Signs white />
      <Beans>
        <View style={{ paddingTop: insets.top + 18, paddingHorizontal: 24 }}>
          <Logo height={22} cup={WHITE} name={WHITE} />
        </View>
        <View style={{ flex: 1 }} />
        <Box
          gap={12}
          px={22}
          style={{
            paddingBottom: Math.max(insets.bottom, 14) + 6,
            width: Math.min(width, 520),
            alignSelf: "center",
          }}
        >
          <T k="h1" style={{ fontSize: byOs(42, 40), lineHeight: byOs(45, 45), letterSpacing: -1.2 }}>
            {"Your roastery,\nin your pocket."}
          </T>
          <T k="body" tone="soft" style={{ paddingBottom: 8 }}>
            What to roast today, who is waiting, and what you kept.
          </T>
          {ways.map((way, i) =>
            way === "apple" ? (
              <AppleButton key={way} white height={50} busy={busy} onPress={() => goWith(way)} />
            ) : (
              <Button
                key={way}
                kind={i === 0 ? "white" : "onPicture"}
                busy={busy}
                onPress={() => goWith(way)}
              >
                {`Continue with ${WAY_NAMES[way]}`}
              </Button>
            ),
          )}
          <Button kind={ways.length === 0 ? "white" : "onPicture"} to={paths.startEmail(was?.email ?? "")}>
            Continue with email
          </Button>
          {wrong ? <Wrong>{wrong}</Wrong> : null}
          {withKey ? (
            <Box at="center">
              <Quiet name="Use a passkey" onPress={withKey} />
            </Box>
          ) : null}
          <Agrees color={WHITE} />
          <Box row wrap spread="between" gap={12} style={{ rowGap: 0 }}>
            <Quiet name="This is the shop’s phone" to={paths.pair} />
            <Quiet name="Not with us yet?" onPress={notYet} />
          </Box>
        </Box>
      </Beans>
    </On>
  );
}
/** What a roastery gets here, and what it costs. Whoever reads it is not signed in. */
const notYet = () => openOnTheWebsite("/for-roasteries");
const Quiet = ({
  to,
  onPress,
  name,
}: {
  readonly to?: typeof paths.pair;
  readonly onPress?: () => void;
  readonly name: string;
}) => (
  <Press to={to} onPress={onPress} style={{ minHeight: 44, justifyContent: "center" }}>
    <T k="small" color={WHITE}>
      {name}
    </T>
  </Press>
);

function OnTablet() {
  const { c, dark } = useLook();
  const { ways, goWith, withKey, busy, wrong } = useWays();
  const was = keptValue<{ email: string }>("was_in");
  const what = byOs("iPad", "tablet");
  return (
    <StartFrame words="Your roastery, on the counter." title={`Whose ${what} is this?`} gap={14}>
      <Press
        to={paths.pair}
        feel="card"
        round={CARD_ROUND}
        style={{ backgroundColor: c.card, padding: 24, flexDirection: "row", alignItems: "center", gap: 20 }}
      >
        <Tile icon="store" shade="blue" size={64} />
        <Box flex gap={3}>
          <T k="h2">The shop’s</T>
          <T k="body" tone="soft">
            It stays here, and everybody on the shift uses it. It shows no amounts of money.
          </T>
        </Box>
        <Icon name="next" size={22} color={c.faint} stroke={2.4} />
      </Press>
      <Box gap={18} p={24} bg={c.card} round={CARD_ROUND}>
        <Box row gap={20}>
          <Tile icon="person" shade="blue" size={64} />
          <Box flex gap={3}>
            <T k="h2">Mine</T>
            <T k="body" tone="soft">
              I see what I see on my phone.
            </T>
          </Box>
        </Box>
        <Box gap={8}>
          {ways.includes("apple") ? (
            <AppleButton white={dark} height={48} busy={busy} onPress={() => goWith("apple")} />
          ) : null}
          <Box row wrap gap={8}>
            {ways.includes("google") ? (
              <Button
                kind={ways[0] === "google" ? "dark" : "soft"}
                small
                flex
                busy={busy}
                onPress={() => goWith("google")}
              >
                Continue with Google
              </Button>
            ) : null}
            <Button
              kind={ways.length === 0 ? "dark" : "soft"}
              small
              flex
              to={paths.startEmail(was?.email ?? "")}
            >
              Continue with email
            </Button>
          </Box>
        </Box>
        {withKey ? (
          <Press onPress={withKey} style={{ minHeight: 44, justifyContent: "center", alignSelf: "center" }}>
            <T k="small" color={c.link}>
              Use a passkey
            </T>
          </Press>
        ) : null}
        {wrong ? <Wrong>{wrong}</Wrong> : null}
        <Agrees />
      </Box>
      <Press onPress={notYet} style={{ minHeight: 48, justifyContent: "center", alignSelf: "center" }}>
        <T k="small" color={c.link}>
          Your roastery is not on Eight Blocks yet?
        </T>
      </Press>
    </StartFrame>
  );
}
