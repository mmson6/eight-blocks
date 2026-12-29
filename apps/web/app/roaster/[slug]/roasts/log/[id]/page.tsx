import { getBatch } from "@eightblocks/contracts";
import { ButtonLink, Facts, Figure, Muted, Note, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { WeighAgain } from "../../../../../../src/numbers/weigh-again";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "One batch" };

const lost = (bps: number): string => `${(bps / 100).toFixed(1)}%`;
const BECAUSE = {
  darker: "Roasted darker on purpose",
  scale: "The scale was wrong",
  got_away: "It got away, and none of it was packed",
} as const;

/** One batch of the roast log: what it lost, why, who got it, and the way to put it right (roasters 4.20). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const here = `roasts/log/${id}`;
  const work = await workFor(slug, here);
  only(work.role !== "accountant");
  const b = await askForPage(getBatch, { params: { shop: slug, id } }, paths.shop(slug, here));
  const usual = b.range
    ? `Usual is ${Math.round(b.range.lowBps / 100)} to ${Math.round(b.range.highBps / 100)}%`
    : "After six batches we know what is usual";
  return (
    <ShopPage
      work={work}
      on="Roast plan"
      back="roasts/log"
      title={`${b.coffee}, batch ${b.number}`}
      sub={`${w.longDay(b.on)}, ${w.clock(b.at)}`}
    >
      <Stack gap={28} className="narrow-tool">
        <Stack gap={4}>
          <Figure size={[52, 68]}>{lost(b.lossBps)}</Figure>
          <Text size={17}>lost. {usual}.</Text>
        </Stack>
        {b.tooMuch && !b.because ? (
          <Note kind="look" title="It lost more than usual" live={false}>
            <span>Darker on purpose, a scale that was not at zero, or a batch that got away?</span>
          </Note>
        ) : null}
        <Facts
          rows={[
            ["In and out", `${b.greenLb.toFixed(2)} lb green, ${b.roastedLb.toFixed(2)} lb roasted`],
            b.was
              ? [
                  "Before",
                  `${b.was.greenLb.toFixed(2)} lb and ${b.was.roastedLb.toFixed(2)} lb. Somebody corrected it`,
                ]
              : null,
            b.by ? ["Weighed by", b.by] : null,
            b.because ? ["Why", BECAUSE[b.because]] : null,
            b.note ? ["Note", b.note] : null,
            [
              "Who got it",
              b.people.length === 0
                ? "Nobody here so far"
                : `${w.list(b.people.slice(0, 6))}${b.people.length > 6 ? `, and ${b.people.length - 6} more` : ""}`,
            ],
          ]}
        />
        <WeighAgain shop={slug} batch={b} />
        {b.people.length > 0 ? (
          <Stack gap={10}>
            <Muted as="p">
              Nobody should drink it, or it did not turn out right? Everybody who got it here hears it from
              us.
            </Muted>
            <div>
              <ButtonLink
                look="second"
                small
                to={paths.shop(slug, "problems/stop", { product: b.coffeeId, roasted: b.on })}
              >
                Take it off sale
              </ButtonLink>
            </div>
          </Stack>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
