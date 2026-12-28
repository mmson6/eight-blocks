import { Linking } from "react-native";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { OwnBag } from "../kit/own-bags";
import { Page } from "../kit/page";
import { T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { byOs } from "../look/os";
import { paths } from "../paths";
import { STORE_PAGE } from "../platform/store";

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
          {byOs("Open the App Store", "Open Google Play")}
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
