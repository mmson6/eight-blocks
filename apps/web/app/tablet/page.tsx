import type { Metadata } from "next";
import { BarePage } from "../../src/frames/site";
import { AddDevice } from "../../src/team/devices";

export const metadata: Metadata = { title: "Add a tablet", robots: { index: false } };

/** For whoever has no second phone at hand: the new tablet says "Open eightblocks.market/tablet and type K7M 42Q" (roasters 1.7, 12.2). */
export default function Page() {
  return (
    <BarePage max={560}>
      <AddDevice />
    </BarePage>
  );
}
