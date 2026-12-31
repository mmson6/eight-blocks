import { getRoastLog, type LogPage } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Dots,
  Halves,
  Icon,
  Muted,
  Note,
  P,
  Row,
  Stack,
  Table,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { BatchNote } from "../../../../../src/numbers/batch-note";
import { ChipLinks } from "../../../../../src/numbers/links";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Roast log" };

const lost = (bps: number): string => `${(bps / 100).toFixed(1)}%`;
const lb = (n: number): string => `${n.toFixed(2)} lb`;

function LossChart({
  p,
  today,
}: {
  readonly p: LogPage & { readonly coffee: NonNullable<LogPage["coffee"]> };
  readonly today: string;
}) {
  const { range, coffee } = p;
  if (!range) return null;
  const every = p.dots.length > 8 ? 3 : 2;
  return (
    <ChartBox
      title={
        p.oddCount === 0
          ? `${coffee.word} loses what it always loses`
          : p.worst
            ? `${w.sentence(w.numberWord(p.oddCount))} ${p.oddCount === 1 ? "batch" : "batches"} of ${coffee.word} lost too much`
            : `${w.sentence(w.numberWord(p.oddCount))} ${p.oddCount === 1 ? "batch" : "batches"} of ${coffee.word} lost less than usual`
      }
      sub={`Usually ${Math.round(range.lowBps / 100)} to ${Math.round(range.highBps / 100)}% of its weight. The pale band is that range.`}
      table={
        <Table
          caption={`Weight lost in each batch of ${coffee.name}`}
          columns={[
            { name: "Roast", width: "34%" },
            { name: "Green in", right: true },
            { name: "Roasted out", right: true },
            { name: "Lost", right: true },
          ]}
          rows={[...p.dots].reverse().map((d) => ({
            key: d.id,
            cells: [w.day(d.on, today), lb(d.greenLb), lb(d.roastedLb), lost(d.lossBps)],
          }))}
        />
      }
    >
      <Dots
        label={`Weight lost in ${p.dots.length === 1 ? "the last batch" : `each of the last ${p.dots.length} batches`} of ${coffee.name}`}
        height={260}
        unit="points"
        low={range.lowBps / 100}
        high={range.highBps / 100}
        middle={range.usualBps / 100}
        dots={p.dots.map((d, i) => ({
          value: d.lossBps / 100,
          name: w.day(d.on, today),
          text: `${lb(d.greenLb)} in, ${lb(d.roastedLb)} out`,
          label: i % every === 0 ? w.monthDay(d.on) : "",
          bad: d.odd,
          ...(d.odd ? { beside: `${lost(d.lossBps)}, ${w.monthDay(d.on)}` } : {}),
        }))}
      />
    </ChartBox>
  );
}

/** Every batch: green in, roasted out (Web 16.9). Everybody on the team reads and writes it. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ coffee?: string }>;
}) {
  const { slug } = await params;
  const { coffee: asked } = await searchParams;
  const work = await workFor(slug, "roasts/log");
  only(work.role !== "accountant");
  const here = paths.shop(slug, "roasts/log", { coffee: asked });
  const p = await askForPage(
    getRoastLog,
    { params: { shop: slug }, query: asked ? { coffee: asked } : {} },
    here,
  );
  const { coffee, worst } = p;
  return (
    <ShopPage
      work={work}
      on="Roast plan"
      back="roasts"
      title="Roast log"
      sub="Every batch: green in, roasted out"
      actions={
        <>
          {leads(work) ? (
            <ButtonLink look="second" small to={paths.shop(slug, "review/files/new", { kind: "roast_log" })}>
              <Icon name="up" size={18} />
              Upload a roast file
            </ButtonLink>
          ) : null}
          <ButtonLink small to={paths.shop(slug, "roasts/weigh")}>
            <Icon name="plus" size={18} />
            Weigh a batch
          </ButtonLink>
        </>
      }
    >
      <Stack gap={[40, 60]}>
        {p.batches.length === 0 ? (
          <P style={{ maxWidth: 640 }}>
            Weigh the green before it goes into the roaster, and the beans when they come out. After six
            batches of a coffee we know what it usually loses, and say so when one is different.
          </P>
        ) : null}
        {p.coffees.length > 1 ? (
          <ChipLinks
            label="Coffees"
            links={p.coffees.map((c) => ({
              label: c.word,
              to: paths.shop(slug, "roasts/log", { coffee: c.id }),
              on: c.id === coffee?.id,
            }))}
          />
        ) : null}
        {coffee && p.range ? <LossChart p={{ ...p, coffee }} today={work.today} /> : null}
        {coffee && !p.range ? (
          <Note
            icon="bean"
            title={`${w.sentence(w.numberWord(Math.max(1, p.needsBatches)))} more ${p.needsBatches === 1 ? "batch" : "batches"} of ${coffee.word}`}
          >
            <span>
              Then we know what it usually loses in the roaster, and point out the one that is different.
            </span>
          </Note>
        ) : null}
        <Halves>
          {coffee && p.range ? (
            <Stack gap={12}>
              <Title>{worst ? "What it cost" : "All as usual"}</Title>
              {worst ? (
                <>
                  <P>
                    The batch of {w.monthDay(worst.on)} came out {worst.shortLb} lb short. That is{" "}
                    {worst.almostOne ? "almost one bag" : `about ${w.count(worst.bags, "bag")}`} you could not
                    sell
                    {worst.cents === null ? "" : `, about ${w.whole(worst.cents)}`}. Once is an accident.
                    Three times in a month is a sensor, a leak, or a tired roaster.
                  </P>
                  {worst.note ? <Muted>Your note: {worst.note}</Muted> : null}
                  <Row>
                    <BatchNote key={worst.id} shop={slug} id={worst.id} note={worst.note} />
                  </Row>
                </>
              ) : (
                <P>
                  Every one of the last {w.count(p.dots.length, "batch", "batches")} of {coffee.word} is
                  inside its usual band, so what we say about its costs is right.
                </P>
              )}
            </Stack>
          ) : null}
          <Stack gap={12}>
            <Title>Why we ask for two weights</Title>
            <P>
              Green in, roasted out. From these two numbers come your real cost of beans, how much green is
              left, and the first sign that something drifts.
            </P>
          </Stack>
        </Halves>
        {p.batches.length > 0 ? (
          <Stack gap={[8, 12]} as="section">
            <Title>Last batches</Title>
            <Table
              caption="Last batches"
              columns={[
                { name: "When", width: "20%" },
                { name: "Coffee", width: "26%" },
                { name: "Green in", right: true },
                { name: "Roasted out", right: true },
                { name: "Lost", right: true },
                { name: "Note" },
                { name: <span className="sr-only">Look at it</span> },
              ]}
              rows={p.batches.map((b) => {
                const when = `${w.day(b.on, work.today)}, ${w.clock(b.at)}`;
                const note = [b.isCorrected ? "Corrected" : null, b.note].filter(Boolean).join(". ");
                return {
                  key: b.id,
                  cells: [
                    when,
                    b.coffee,
                    lb(b.greenLb),
                    lb(b.roastedLb),
                    lost(b.lossBps),
                    note,
                    <ButtonLink
                      key="look"
                      look="second"
                      small
                      to={paths.shop(slug, `roasts/log/${b.id}`)}
                      label={`Look at ${b.coffee}, ${when}`}
                    >
                      Look
                    </ButtonLink>,
                  ],
                  phone: {
                    title: b.coffee,
                    sub: `${when}. ${lb(b.greenLb)} in, ${lb(b.roastedLb)} out${note ? `. ${note}` : ""}`,
                    action: (
                      <ButtonLink
                        look="second"
                        small
                        to={paths.shop(slug, `roasts/log/${b.id}`)}
                        label={`${lost(b.lossBps)}. Look at ${b.coffee}, ${when}`}
                      >
                        {lost(b.lossBps)}
                      </ButtonLink>
                    ),
                  },
                };
              })}
            />
            {leads(work) ? (
              <Muted>
                Already use Artisan, Cropster, or RoasTime? Upload the file and we read the two weights.
              </Muted>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
