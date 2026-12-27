import { lookAtBatch } from "@eightblocks/contracts";
import { ButtonLink, P, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { type Words, word } from "../../../../../src/server/order";
import { type ShopParams, workFor } from "../../../../../src/server/work";
import { StopBatch } from "../../../../../src/work/stop-batch";

export const metadata: Metadata = { title: "Stop a batch" };

export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const [coffee, roasted] = await Promise.all([word(searchParams, "coffee"), word(searchParams, "roasted")]);
  const [work, look] = await Promise.all([
    workFor(slug, "problems/stop"),
    askForPage(
      lookAtBatch,
      {
        params: { shop: slug },
        query: { ...(coffee ? { product: coffee } : {}), ...(roasted ? { roasted } : {}) },
      },
      paths.shop(slug, "problems/stop", { coffee, roasted }),
    ),
  ]);
  return (
    <ShopPage
      work={work}
      on="Problems"
      back="problems"
      title="Stop a batch"
      sub="It leaves the page at once. You can open it again."
    >
      {look.chosen ? (
        <StopBatch shop={slug} today={work.today} look={look} />
      ) : (
        <Stack gap={18} className="narrow-tool">
          {look.roasts.length > 0 ? (
            <>
              <P>
                Nobody has this roast from here, so there is no one we could write to. If bags of it left
                another way, call whoever got them.
              </P>
              <div>
                <ButtonLink look="second" to={paths.shop(slug, "problems/stop")}>
                  Choose another roast
                </ButtonLink>
              </div>
            </>
          ) : (
            <>
              <P>Nothing was roasted for orders from here in the last weeks, so there is nothing to stop.</P>
              <div>
                <ButtonLink look="second" to={paths.shop(slug, "problems")}>
                  Back to problems
                </ButtonLink>
              </div>
            </>
          )}
        </Stack>
      )}
    </ShopPage>
  );
}
