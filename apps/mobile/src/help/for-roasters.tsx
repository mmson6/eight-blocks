import { Image } from "expo-image";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { Page } from "../kit/page";
import { T } from "../kit/text";
import { byOs } from "../look/os";
import { useMe } from "../me/visitor";
import { paths } from "../paths";
import { openOnTheWebsite } from "../platform/web-page";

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
          onPress={() => openOnTheWebsite(shop ? `/roaster/${shop.slug}` : "/for-roasteries")}
        >
          {shop ? `Open ${shop.name}` : "Open the website"}
        </Button>
      }
    >
      <Image
        source={PHOTO}
        style={{ width: "100%", height: 300, borderRadius: byOs(28, 24) }}
        contentFit="cover"
        alt=""
      />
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
