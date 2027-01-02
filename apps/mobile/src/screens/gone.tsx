import { TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import type { Href } from "expo-router";
import { paths } from "../paths";

/** An old link (App 10.9), or something that has gone since. */
export function Gone({
  title,
  text,
  home = paths.today,
  go,
}: {
  readonly title?: string;
  readonly text?: string;
  readonly home?: Href;
  /** The button to `home`. Without it, it leads to the shop. */
  readonly go?: string;
}) {
  return (
    <Page home={home}>
      <TroubleCard
        trouble="gone"
        title={title}
        text={text}
        again={() => undefined}
        {...(go ? { goes: { name: go, to: home } } : {})}
      />
    </Page>
  );
}

export function GoneScreen() {
  return <Gone />;
}
