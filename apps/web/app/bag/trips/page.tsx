import { lookAtBag } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BAG_COOKIE, readBag } from "../../../src/bag/cookie";
import { Trips } from "../../../src/bag/trips";
import { SitePage } from "../../../src/frames/site";
import { ask } from "../../../src/server/api";

export const metadata: Metadata = { title: "One trip or two?", robots: { index: false } };

/** Two dates at one roaster (Web 2.8). */
export default async function TripsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ shop?: string }>;
}) {
  const { shop: id } = await searchParams;
  const wish = readBag((await cookies()).get(BAG_COOKIE)?.value);
  if (wish.lines.length === 0) redirect("/bag");
  const bagWith = (trips: "one" | "two") =>
    ask(lookAtBag, {
      body: {
        lines: [...wish.lines],
        shops: [
          ...wish.shops.filter((s) => s.roasteryId !== id),
          { roasteryId: id ?? "", get: wish.shops.find((s) => s.roasteryId === id)?.get ?? "pickup", trips },
        ],
      },
    });
  const [one, two] = await Promise.all([bagWith("one"), bagWith("two")]);
  const shop = one.shops.find((s) => s.shop.id === id);
  const twice = two.shops.find((s) => s.shop.id === id);
  if (!shop?.twoDates || !twice) redirect("/bag");
  return (
    <SitePage max={620}>
      <Trips
        once={shop}
        twice={twice}
        lines={one.lines.filter((l) => l.shopId === id)}
        today={one.today}
        first={wish.shops.find((s) => s.roasteryId === id)?.trips ?? "one"}
      />
    </SitePage>
  );
}
