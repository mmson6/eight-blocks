import { paths as onTheWeb } from "@eightblocks/contracts/paths";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Page } from "@eightblocks/phone/kit/page";
import { Photo } from "@eightblocks/phone/kit/photo";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import { paths } from "../paths";

const PHOTO = require("../../assets/moods/tray.jpg") as number;

/** "I run a roastery" (App 8.31). The shop is run on the website, on a laptop or a phone. */
export function ForRoastersScreen() {
  const shop = useMe()?.shops[0];
  return (
    <Page
      home={paths.settings}
      tall
      footer={
        <Button
          icon="out"
          onPress={() => openOnTheWebsite(shop ? onTheWeb.shop(shop.slug) : onTheWeb.forRoasteries)}
        >
          {shop ? `Open ${shop.name}` : "Open the website"}
        </Button>
      }
    >
      <Photo source={PHOTO} style={{ width: "100%", height: 300, borderRadius: byOs(28, 24) }} alt="" />
      <Box gap={12}>
        <T k="h1" style={{ fontSize: 38, lineHeight: 42 }}>
          Your regulars cost you nothing.
        </T>
        <T k="body" tone="soft">
          You pay only for the people we bring. Orders, the roast plan, payouts, and what you kept each week
          run in your browser, on a laptop or a phone.
        </T>
      </Box>
    </Page>
  );
}
