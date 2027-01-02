import { whoAmI } from "@eightblocks/contracts";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { useMe } from "@eightblocks/phone/me/me";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import { useEffect } from "react";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { signOut } from "../shop/whose";
import { StartFrame } from "./frame";
import { useGoOn } from "./go-in";

/** The end of an address that Apple makes up for somebody who does not want to show their own. */
const HIDDEN_BY_APPLE = "@privaterelay.appleid.com";
const A_WHILE = 20_000;

/** Signed in, and on no team (1.4). Most of them wanted the other app. */
export function NonePage() {
  const me = useMe();
  const goOn = useGoOn();
  const { busy, wrong, run } = usePress();
  const isIn = Boolean(me?.shops?.length);
  // Somebody lets them in while this page is open: the owner presses one button in an email.
  useEffect(() => {
    if (isIn) goOn(paths.today);
    const asks = setInterval(() => void renew(whoAmI), A_WHILE);
    return () => clearInterval(asks);
  }, [isIn, goOn]);
  const isHidden = me?.email.endsWith(HIDDEN_BY_APPLE) ?? false;
  return (
    <StartFrame
      words="Your roastery, on the counter."
      title="This app is for the people behind the counter."
      {...(me
        ? {
            sub: isHidden
              ? "Apple hides your email from us, so we do not know who you are. Go on with the email that your shop has given us."
              : `${me.email} is not on the team of any roastery.`,
          }
        : {})}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button
            kind={isHidden ? "main" : "soft"}
            busy={busy}
            onPress={() =>
              void run(async () => {
                await signOut();
                goOn(isHidden ? paths.startEmail("") : paths.start);
              })
            }
          >
            {isHidden ? "Continue with that email" : "Use another email"}
          </Button>
          {/* The sign-in has made an account, so there has to be a way out of it here, too (App Store, 5.1.1). */}
          {me ? (
            <Button kind="plain" small onPress={() => openOnTheWebsite("/account/delete")}>
              Delete this account
            </Button>
          ) : null}
        </>
      }
    >
      <Rows inset={62}>
        <Row
          title="I run a roastery"
          sub="Find your page and make it yours. Two minutes"
          picture={<Tile icon="store" />}
          leaves
          onPress={() => openOnTheWebsite("/claim")}
        />
        <Row
          title="I work at one"
          sub="Find it, and we ask the owner. One tap there, and you are in"
          picture={<Tile icon="people" />}
          leaves
          onPress={() => openOnTheWebsite("/claim")}
        />
        <Row
          title="I want to buy coffee"
          sub="That is our other app, and our website"
          picture={<Tile icon="bag" shade="blue" />}
          leaves
          onPress={() => openOnTheWebsite("/")}
        />
      </Rows>
    </StartFrame>
  );
}
