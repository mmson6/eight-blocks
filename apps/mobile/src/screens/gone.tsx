import type { Href } from "expo-router";
import { TroubleCard } from "../kit/loaded";
import { Page } from "../kit/page";
import { paths } from "../paths";

/** An old link (App 10.9), or something that has gone since. */
export function Gone({
  title,
  text,
  home = paths.today,
}: {
  readonly title?: string;
  readonly text?: string;
  readonly home?: Href;
}) {
  return (
    <Page home={home}>
      <TroubleCard trouble="gone" title={title} text={text} again={() => undefined} />
    </Page>
  );
}

export function GoneScreen() {
  return <Gone />;
}
