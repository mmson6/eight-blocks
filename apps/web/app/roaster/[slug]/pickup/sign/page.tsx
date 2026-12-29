import { getPlace } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { LogoPicture } from "../../../../../src/frames/logo";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { PaperPage } from "../../../../../src/work/paper";

export const metadata: Metadata = { title: "A sign for the place of pickup" };

/** Where somebody stands who has paid already (roasters 8.4). Without it they stand in the line. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "pickup/sign");
  only(leads(work) && work.status !== "page_only");
  const place = await askForPage(getPlace, { params: { shop: slug } }, paths.shop(slug, "pickup/sign"));
  return (
    <PaperPage back={paths.shop(slug, "pickup")}>
      <div className="counter-sign">
        <LogoPicture height={44} />
        <h1>Pickup</h1>
        <p className="counter-sign__say">
          {place.proof === "code" ? "Show us your code." : "Say your first name."}
        </p>
        <p>
          You have paid already, so you do not need to stand in line.
          {place.ringsHere ? " Or press “I am here” on your phone." : ""}
        </p>
        <p className="counter-sign__shop">{w.shortShop(work.name)}</p>
      </div>
    </PaperPage>
  );
}
