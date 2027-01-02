import { getPageOfShop, getSetup, listShopCoffees, type NotReady } from "@eightblocks/contracts";
import { isNotOpenYet, isOnPage } from "@eightblocks/core/live";
import { ButtonLink, Facts, Inline, Lined, Muted, Note, P, Photo, Stack, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupPage } from "../../../../../src/frames/setup";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";
import { OpenForm } from "../../../../../src/setup/open-form";

export const metadata: Metadata = { title: "Check and open" };

/** What is still missing, in the words of the steps, and the page on which it can be done. */
const STILL: Readonly<
  Record<Exclude<NotReady, "our_look" | "tax_rate">, readonly [text: string, page: string]>
> = {
  license: ["Send your food license", "open/business"],
  tax_account: ["Add your account at the tax office", "open/business"],
  phone: ["Add a phone number. Customers see it next to every coffee", "page"],
  agreement: ["Sign the agreement", "open/agreement"],
  coffee: ["Put one coffee on sale", "coffees"],
  pickup_or_shipping: ["Choose pickup, shipping, or both", "pickup"],
};

/** Web 6.9 */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = paths.shop(slug, "open/check");
  const work = await workFor(slug, "open/check");
  only(work.can.manager);
  if (!isNotOpenYet(work.state)) redirect(paths.shop(slug));
  const at = { params: { shop: slug } };
  const [s, page, shelf] = await Promise.all([
    askForPage(getSetup, at, here),
    askForPage(getPageOfShop, at, here),
    askForPage(listShopCoffees, at, here),
  ]);
  // A license that is with us is our turn. So are the tax rate of the town and our own look.
  const waiting = s.papers.some((p) => p.state.is === "waits");
  const missing = s.missing.filter(
    (m): m is keyof typeof STILL => m !== "our_look" && m !== "tax_rate" && !(m === "license" && waiting),
  );
  const coffees = shelf.coffees.filter((c) => isOnPage(c.state));
  const roasts = s.roastDays.map((d) => w.weekdayLong(d.weekday));
  const [photo] = page.photos;
  return (
    <SetupPage work={work} title="This is what customers will see" sub="Only you can see it until you open.">
      <Lined>
        <Stack gap={16}>
          <Photo
            photo={photo ? { url: photo.url, alt: photo.alt } : null}
            name={page.name}
            height={[210, 360]}
            priority
          />
          <Title>{page.name}</Title>
          {page.story ? <P>{page.story}</P> : null}
          <Muted>{roasts.length > 0 ? `Roasts ${w.list(roasts)}` : "No roast days yet"}</Muted>
          {coffees.length > 0 ? (
            <Facts
              rows={coffees.slice(0, 8).map((c) => {
                const prices = c.sizes.map((x) => x.cents);
                return [c.name, prices.length > 0 ? w.price(Math.min(...prices)) : ""] as const;
              })}
            />
          ) : null}
        </Stack>
      </Lined>
      {missing.length > 0 ? (
        <Stack gap={24}>
          <Note kind="look" live={false} title="Before you can open">
            <ul className="plain-list">
              {missing.map((m) => (
                <li key={m}>
                  <Inline to={paths.shop(slug, STILL[m][1])}>{STILL[m][0]}</Inline>
                </li>
              ))}
            </ul>
          </Note>
          <div>
            <ButtonLink look="second" full="phone" to={paths.shop(slug, "open")}>
              Back to the steps
            </ButtonLink>
          </div>
        </Stack>
      ) : (
        <OpenForm
          shop={slug}
          days={s.daysToChoose}
          roasts={s.roasts}
          asked={s.asked}
          timeZone={work.timeZone}
          today={work.today}
        />
      )}
    </SetupPage>
  );
}
