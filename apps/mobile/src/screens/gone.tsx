import { TroubleCard } from "../kit/loaded";
import { Page } from "../kit/page";
import { paths } from "../paths";

/** An old link (App 10.9). */
export function GoneScreen() {
  return (
    <Page home={paths.today}>
      <TroubleCard trouble="gone" again={() => undefined} />
    </Page>
  );
}
