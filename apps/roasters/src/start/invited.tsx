import { askForInvite, lookAtInvite, type Role } from "@eightblocks/contracts";
import { INVITE_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { auth } from "@eightblocks/phone/api/auth";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import type { IconName } from "@eightblocks/phone/kit/icon";
import { StillComing, troubleOf } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Hint, Tile } from "../kit/parts";
import { paths } from "../paths";
import { initials } from "../settings/initials";
import { useTablet } from "../shop/tablet";
import { signOut } from "../shop/whose";
import { Agrees, StartFrame } from "./frame";
import { invited, useGoIn, useGoOn } from "./go-in";

const AS: Readonly<Record<Role, string>> = {
  owner: "As an owner",
  manager: "As a manager",
  staff: "As staff",
  accountant: "As an accountant",
};
const CAN: Readonly<Record<Role, readonly (readonly [IconName, string])[]>> = {
  staff: [
    ["flame", "See what to roast and pack"],
    ["people", "Hand bags over, and print labels"],
    ["tag", "Mark a coffee sold out"],
  ],
  manager: [
    ["flame", "Everything for the roast and the counter"],
    ["bean", "Change coffees, prices and roast days"],
    ["chart", "See the numbers and the payouts"],
  ],
  accountant: [
    ["chart", "See numbers, costs and receipts"],
    ["receipt", "See what the tax form needs"],
  ],
  owner: [
    ["flame", "Everything for the roast and the counter"],
    ["chart", "See and change everything, the bank too"],
    ["people", "Invite somebody to the team"],
  ],
};
const NOT: Readonly<Record<Role, string | null>> = {
  staff: "You do not see amounts of money. An owner can show you the Monday review.",
  manager: "You do not see the team, and you do not change the bank.",
  accountant: "You do not see customers, and nothing changes by looking.",
  owner: null,
};

const WORDS = "Welcome to the team.";

/** Behind the button of an invite (1.5): who asks, as what, and for which email. */
export function InvitedPage() {
  const tablet = useTablet();
  return tablet ? <NotOnThisOne isPhone={tablet.kind === "phone"} /> : <Invite />;
}

/** Whoever joined here would sign the tablet of the shop out, and nobody could work with it anymore. */
function NotOnThisOne({ isPhone }: { readonly isPhone: boolean }) {
  const goOn = useGoOn();
  const what = isPhone ? "phone" : byOs("iPad", "tablet");
  return (
    <StartFrame
      words={WORDS}
      title="This invite is for your own phone."
      sub={`This ${what} belongs to the shop and works for everybody already. Open the email on your phone, and you are in there, too.`}
      footer={
        <Button large onPress={() => goOn(paths.today)}>
          Go on
        </Button>
      }
    />
  );
}

function Invite() {
  const { link = "" } = useLocalSearchParams<{ link: string }>();
  const { c } = useLook();
  const me = useMe();
  const go = useGo();
  const goOn = useGoOn();
  const goIn = useGoIn();
  const { busy, wrong, run } = usePress();
  const [isAsked, setIsAsked] = useState(false);
  const of = useAsk(lookAtInvite, { params: { link } }, { fresh: 60 });
  const i = of.data;
  // Without a signal nobody knows whether the link is right, and then the page says that.
  const isWrong = of.error !== null && troubleOf(of.error) === "gone";
  if (!i)
    return (
      <StartFrame words={WORDS} {...(isWrong ? { title: "This link does not work." } : {})}>
        {isWrong ? (
          <>
            <T k="body" tone="soft">
              Open it once more from the email. If it still does not work, whoever has invited you can send a
              new one.
            </T>
            <Button onPress={() => goOn(me ? paths.today : paths.start)}>Go on</Button>
          </>
        ) : (
          <StillComing of={[of]} />
        )}
      </StartFrame>
    );
  const shop = w.shortShop(i.shop.name);
  if (i.state !== "open") {
    const again = () =>
      run(async () => {
        await ask(askForInvite, { params: { link }, body: {} });
        setIsAsked(true);
      });
    const onward = () => goOn(me ? paths.today : paths.start);
    return (
      <StartFrame
        words={WORDS}
        title={
          i.state === "used"
            ? `You are on the team of ${shop} already.`
            : isAsked
              ? "They know it now."
              : "This invite has ended."
        }
        sub={
          i.state === "used"
            ? "Sign in with the email it went to."
            : isAsked
              ? `A new invite comes to ${i.email}. Open it on this ${byOs("iPhone or iPad", "device")}.`
              : i.mayAsk
                ? `It worked for ${w.span(INVITE_DAYS)}. One tap asks for a new one.`
                : `It worked for ${w.span(INVITE_DAYS)}. ${w.firstName(i.by)} can send you a new one.`
        }
        footer={
          i.mayAsk && !isAsked ? (
            <>
              <Wrong>{wrong}</Wrong>
              <Button large busy={busy} onPress={() => void again()}>
                Ask for a new one
              </Button>
              <Button kind="plain" onPress={onward}>
                {me ? "Go on" : "Sign in"}
              </Button>
            </>
          ) : (
            <Button large onPress={onward}>
              {me ? "Go on" : "Sign in"}
            </Button>
          )
        }
      />
    );
  }
  const isThem = me?.email.toLowerCase() === i.email.toLowerCase();
  const join = () =>
    run(
      async () => {
        invited.set({ link });
        if (isThem) return goIn();
        // Whoever is signed in here as somebody else is not the one who is meant.
        if (me) await signOut();
        invited.set({ link });
        await auth("/email-otp/send-verification-otp", { email: i.email, type: "sign-in" });
        goingIn.set({ email: i.email });
        go(paths.startCode);
      },
      (error) => (error.code === "code_ended" ? "This invite has ended in the meantime." : null),
    );
  return (
    <StartFrame
      words={WORDS}
      gap={14}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={() => void join()}>
            Join
          </Button>
          <Button kind="plain" onPress={() => goOn(me ? paths.today : paths.start)}>
            Not now
          </Button>
        </>
      }
    >
      <Box w={76} h={76} round={24} bg={c.blue} at="center" spread="center">
        <T k="h1" color={c.onBlue} maxFontSizeMultiplier={1}>
          {initials(shop)}
        </T>
      </Box>
      <T k="h1">{`${w.firstName(i.by)} wants you on the team of ${shop}.`}</T>
      <T k="body" tone="soft">
        {`${AS[i.role]}. You can:`}
      </T>
      <Rows inset={62}>
        {/* A role that is younger than this version stands there without its list. */}
        {(CAN[i.role] ?? []).map(([icon, title]) => (
          <Row key={title} title={title} picture={<Tile icon={icon} />} />
        ))}
      </Rows>
      {NOT[i.role] ? (
        <T k="small" tone="soft">
          {NOT[i.role]}
        </T>
      ) : null}
      <Hint icon="talk">
        {isThem
          ? `You are signed in as ${i.email}, and that is the address it went to.`
          : `The invite went to ${i.email}, so you join with this address. We send a code to it.`}
      </Hint>
      {isThem ? null : <Agrees />}
    </StartFrame>
  );
}
