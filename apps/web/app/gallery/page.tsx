import { Rule, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Charts } from "../../src/gallery/charts";
import { Buttons, Fields, GalleryTitle, Lists, Words } from "../../src/gallery/kit";

export const metadata: Metadata = { title: "Every piece, in every state" };
export const dynamic = "force-dynamic";

/** Every piece of packages/ui on one page, for the browser tests and for whoever changes one. The real site has no such page. */
export default function Gallery() {
  if (process.env.NODE_ENV === "production" && process.env.GALLERY !== "yes") notFound();
  return (
    <main className="wrap" id="main">
      <Stack gap={56} className="gallery">
        <GalleryTitle />
        <Words />
        <Rule />
        <Buttons />
        <Fields />
        <Lists />
        <Charts />
      </Stack>
    </main>
  );
}
