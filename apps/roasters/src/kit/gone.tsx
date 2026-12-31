import { TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { paths } from "../paths";

/** An address that this version does not know. Without a page for it the router shows one of its own, for programmers. */
export function GoneScreen() {
  return (
    <Page home={paths.today}>
      <TroubleCard trouble="gone" again={() => undefined} />
    </Page>
  );
}
