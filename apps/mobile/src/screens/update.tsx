import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { STORE_NAME, STORE_PAGE } from "@eightblocks/phone/platform/store-page";
import { Linking } from "react-native";
import { OwnBag } from "../kit/own-bags";
import { paths } from "../paths";

/** The app is too old to order (App 10.5). Everything else in it still works, so the page can be closed. */
export function UpdateScreen() {
  return (
    <Page
      field={fieldOf("lemon")}
      leave="close"
      home={paths.today}
      tall
      footer={
        <Button kind="dark" onPress={() => void Linking.openURL(STORE_PAGE)}>
          {`Open ${STORE_NAME}`}
        </Button>
      }
    >
      <Box gap={12}>
        <T k="hero">This version is too old to take orders.</T>
        <T tone="soft">The new one takes a minute. Your orders and shelf stay as they are.</T>
      </Box>
      <Box at="center" pt={8}>
        <OwnBag of="yirg" height={380} />
      </Box>
    </Page>
  );
}
