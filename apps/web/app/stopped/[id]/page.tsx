import { getStop } from "@hereabouts/contracts";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { PublicStop } from "../../../src/orders/stop-page";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

type Props = { readonly params: Promise<{ id: string }> };
const load = async ({ params }: Props) => {
  const { id } = await params;
  return askForPage(getStop, { params: { id } }, paths.stopped(id));
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const stop = await load(props);
  return {
    title: `Do not drink ${stop.coffee} from ${stop.shop.name}, roasted ${w.monthDay(stop.roastedOn)}`,
  };
}

/** The sign on the shop's door leads here. Everybody may read it. */
export default async function Page(props: Props) {
  const stop = await load(props);
  return (
    <SitePage max={620}>
      <PublicStop stop={stop} today={w.dayAt(stop.toldAt, stop.shop.timeZone)} />
    </SitePage>
  );
}
