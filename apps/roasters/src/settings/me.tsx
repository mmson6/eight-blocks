import { addShopDevice, askForShop } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { VERSION } from "@eightblocks/phone/api/site";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { MyPicture } from "../kit/bars";
import { Pane } from "../kit/pane";
import { Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { signOut } from "../shop/whose";
import { signInAsDevice, whatThisIs } from "../start/pairing";
import { setLocksNumbers, useLocksNumbers, useOwnWay } from "./numbers-lock";

/** Whose phone this is, and what only this person sets (8.11). */
export function MePage() {
  const { work, role, leads, seesMoney, worksThere } = useShop();
  const isPhone = useShape() === "phone";
  const isShops = useTablet() !== null;
  if (isShops)
    return (
      <Pane title="This one belongs to the shop." home={paths.today}>
        <T k="body" tone="soft">
          It works as staff, for everybody on the shift.
        </T>
      </Pane>
    );
  return (
    <Pane
      leave="close"
      home={paths.today}
      gap={14}
      head={
        <Box row gap={16} pb={2}>
          <MyPicture name={work.me.name} size={isPhone ? 64 : 92} />
          <Box flex gap={2}>
            <T k="h1">{work.me.name || "You"}</T>
            <T k="small" tone="soft">
              {`${w.ROLE_NAMES[role]} of ${w.shortShop(work.name)}. ${work.me.email}`}
            </T>
          </Box>
        </Box>
      }
    >
      <Rows inset={62}>
        {isPhone && worksThere ? (
          <Row title="Alerts" picture={<Tile icon="bell" />} to={paths.shopAt("alerts")} />
        ) : null}
        {seesMoney ? <AsksWho /> : null}
        {leads && isPhone ? (
          <Row title="Add a tablet for the shop" picture={<Tile icon="tablet" />} to={paths.addTablet} />
        ) : null}
      </Rows>
      {leads && !isPhone ? <GiveItToTheShop /> : null}
      <Rows inset={62}>
        {isPhone ? (
          <Row
            title="Help"
            sub="Write to us, or call"
            picture={<Tile icon="help" />}
            to={paths.shopAt("help")}
          />
        ) : null}
        <Row
          title="Your account"
          sub="Name, email, devices, delete it"
          picture={<Tile icon="globe" />}
          to={paths.ours("/account")}
        />
        {work.others ? <Row title="Another shop" picture={<Tile icon="repeat" />} to={paths.which} /> : null}
      </Rows>
      <SignOut />
      <T k="small" tone="soft" center={isPhone}>
        {`Eight Blocks for Roasters ${VERSION}`}
      </T>
    </Pane>
  );
}

/** "Ask for Face ID", before the numbers and the payouts. Only where the device can ask. */
function AsksWho() {
  const way = useOwnWay();
  const [locks] = useLocksNumbers();
  if (!way) return null;
  return (
    <Row
      title={`Ask for ${way}`}
      sub="Before Numbers and Payouts"
      picture={<Tile icon="faceId" />}
      control={<Switch label={`Ask for ${way}`} on={locks} onChange={(on) => void setLocksNumbers(on)} />}
    />
  );
}

function SignOut() {
  const router = useRouter();
  const { busy, wrong, run } = usePress();
  return (
    <>
      <Rows inset={62}>
        <Row
          title="Sign out"
          picture={<Tile icon="signOut" />}
          busy={busy}
          onPress={() =>
            void run(async () => {
              await signOut();
              if (router.canDismiss()) router.dismissAll();
              router.replace(paths.start);
            })
          }
        />
      </Rows>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** Whoever leads the shop holds the new tablet in their hands: then nobody has to scan anything. */
function GiveItToTheShop() {
  const { shop, work } = useShop();
  const router = useRouter();
  const { busy, wrong, run } = usePress();
  const [asks, setAsks] = useState(false);
  const what = byOs("iPad", "tablet");
  const give = () =>
    run(async () => {
      const me = await whatThisIs();
      const { id, code } = await ask(askForShop, { body: me });
      await ask(addShopDevice, { params: { shop }, body: { code } });
      await signOut();
      await signInAsDevice({ id, secret: me.secret });
      if (router.canDismiss()) router.dismissAll();
      router.replace(paths.place);
    });
  return (
    <>
      <Rows inset={62}>
        <Row
          title={`Give this ${what} to the shop`}
          sub="Then it works as staff, and you are signed out"
          picture={<Tile icon="tablet" />}
          onPress={() => setAsks(!asks)}
        />
      </Rows>
      {asks ? (
        <Card gap={12}>
          <T k="body">
            {`Everybody on the shift uses it then: orders, roasts and coffees, and no amounts. It stays with ${w.shortShop(work.name)} when somebody leaves.`}
          </T>
          <Wrong>{wrong}</Wrong>
          <Box row gap={8}>
            <Button small flex busy={busy} onPress={() => void give()}>
              {`Yes, give it to the shop`}
            </Button>
            <Button kind="soft" small flex onPress={() => setAsks(false)}>
              No
            </Button>
          </Box>
        </Card>
      ) : null}
    </>
  );
}
