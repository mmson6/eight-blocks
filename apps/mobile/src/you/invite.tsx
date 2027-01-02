import { getMyInvite } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { isBrowser } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { OwnBag } from "../kit/own-bags";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";
import { shareThis } from "../shop/share";

/** "You both get 150 points." (App 8.9) */
export function InviteScreen() {
  const me = useMe();
  const { height } = useLook();
  const page = useAsk(getMyInvite, {}, { keep: true, when: Boolean(me) });
  const i = page.data?.invite;
  if (me === null)
    return (
      <NeedsAccount title="Bring a friend" text="You both get points, so you need an account for yours." />
    );
  if (!page.data)
    return (
      <Page home={paths.you}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  if (!i)
    return (
      <Page title="Bring a friend" home={paths.you}>
        <T k="body" tone="soft">
          Nobody can invite right now. The points you have stay as they are.
        </T>
      </Page>
    );
  const share = async () => {
    await shareThis({
      title: `Fresh coffee from roasters near you. Your first bag comes with ${w.count(i.points, "point")}.`,
      url: i.url,
    });
    if (isBrowser) say("The link is copied");
  };
  const bag = Math.min(300, height * 0.34);
  return (
    <Page
      field={fieldOf("raspberry")}
      home={paths.you}
      tall
      footer={
        <>
          <Button kind="white" onPress={() => void share()}>
            Share my link
          </Button>
          <T k="tiny" tone="soft" center>
            For people who have never ordered here. They see your first name.
          </T>
        </>
      }
    >
      <Box gap={12}>
        <T k="hero">{`You both get ${w.count(i.points, "point")}.`}</T>
        <T k="body" tone="soft">
          {`That is ${w.usd(i.worthCents)} each. Yours arrive when their first order does.`}
        </T>
        {i.joined > 0 ? (
          <T k="body" w={600}>
            {[
              `${w.count(i.joined, "friend")} joined`,
              i.waiting > 0
                ? `${i.waiting === 1 ? "one waits" : `${i.waiting} wait`} for their coffee`
                : null,
              i.got > 0 ? `${w.count(i.got, "point")} for you so far` : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </T>
        ) : null}
      </Box>
      <Box row spread="center" aria-hidden>
        <View style={{ transform: [{ rotate: "-7deg" }], marginRight: -36 }}>
          <OwnBag of="pink" height={bag} />
        </View>
        <View style={{ transform: [{ rotate: "7deg" }] }}>
          <OwnBag of="guji" height={bag} />
        </View>
      </Box>
    </Page>
  );
}
