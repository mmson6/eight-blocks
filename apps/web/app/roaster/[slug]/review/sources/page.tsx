import { type ConnectPage, getSources, type OwnPlace } from "@hereabouts/contracts";
import { ButtonLink, Icon, Muted, Note, P, Stack, State, Table, Title } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ShopPage } from "../../../../../src/frames/shop";
import { Connected } from "../../../../../src/numbers/connected";
import { LetUsLook, RatesForm } from "../../../../../src/numbers/sources-forms";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Where your numbers come from" };

const BRINGS: Readonly<Record<OwnPlace, readonly [name: string, brings: string]>> = {
  website: ["Your website", "Orders, as a file from Shopify, Squarespace, Wix, or WooCommerce"],
  counter: ["Counter", "The file from your register, or just its total"],
  wholesale: ["Wholesale", "What went out, paid or not"],
};
interface Source {
  readonly name: string;
  readonly brings: string;
  readonly now: ReactNode;
  readonly last: string;
  readonly action: ReactNode;
}
function sourcesOf(p: ConnectPage, shop: string, changes: boolean): Source[] {
  const button = (to: string, words: string, about: string) =>
    changes ? (
      <ButtonLink look="second" small to={to} label={`${words}: ${about}`}>
        {words}
      </ButtonLink>
    ) : null;
  const day = (on: string | null) => (on ? w.day(on) : "");
  return [
    ...(p.sellsHere
      ? [
          {
            name: "Hereabouts",
            brings: "Orders, fees, payouts",
            now: <State tone="good">Live</State>,
            last: "Always",
            action: null,
          },
        ]
      : []),
    ...p.places.map((x): Source => {
      const [name, brings] = BRINGS[x.place];
      const until = x.until ? `Until ${w.day(x.until)}` : "";
      if (x.connected)
        return {
          name,
          brings: `Orders from ${w.SOURCE_NAMES[x.connected]}, by themselves`,
          now: x.waits ? (
            <State tone="look">{w.count(x.waits.count, "order")} to look at</State>
          ) : (
            <State tone="good">Live</State>
          ),
          last: until,
          action: x.waits ? button(paths.shop(shop, `review/files/${x.waits.fileId}`), "Look", name) : null,
        };
      return {
        name,
        brings,
        now: <State>{x.how === "file" ? "File" : x.how === "typed" ? "Typed" : "Nothing yet"}</State>,
        last: until,
        action:
          x.place === "wholesale" || x.how === "typed"
            ? button(paths.shop(shop, "review/week"), "Type it", name)
            : button(
                paths.shop(shop, "review/files/new", { place: x.place }),
                x.how === "file" ? "Upload the next" : "Upload a file",
                name,
              ),
      };
    }),
    {
      name: "Costs",
      brings: "Photos, invoices, regular costs",
      now:
        p.costs.waiting > 0 ? (
          <State tone="look">{p.costs.waiting} waiting</State>
        ) : p.costs.withoutReceipt > 0 ? (
          <State tone="look">{p.costs.withoutReceipt} without a receipt</State>
        ) : (
          <State>{p.costs.on ? "Typed" : "Nothing yet"}</State>
        ),
      last: day(p.costs.on),
      action: button(paths.shop(shop, "costs"), "Look", "costs"),
    },
    {
      name: "Green coffee",
      brings: "What you bought, roasted, and counted",
      now: <State>{p.green.on ? "Counted" : p.green.lots > 0 ? "Not counted" : "Nothing yet"}</State>,
      last: day(p.green.on),
      action: button(paths.shop(shop, "ahead/green/count"), "Count", "green coffee"),
    },
  ];
}

/** Where the numbers come from, and what a sale costs at each place (Web 18.6). */
export default async function Page({
  params,
  searchParams,
}: ShopParams & {
  readonly searchParams: Promise<{ connected?: string; connect?: string; store?: string }>;
}) {
  const { slug } = await params;
  const { connected, connect, store } = await searchParams;
  const work = await workFor(slug, "review/sources");
  only(seesMoney(work));
  const p = await askForPage(
    getSources,
    { params: { shop: slug } },
    paths.shop(slug, "review/sources", { connected, connect, store }),
  );
  const fresh = p.connected.find((x) => x.source === connected);
  const changes = leads(work);
  // Once somebody can connect something, that is the shortest way. Until then it is news of what comes.
  const canAny = Object.values(p.canConnect).some(Boolean) || p.connected.length > 0;
  const byThemselves = (
    <Connected
      shop={slug}
      can={p.canConnect}
      sources={p.connected}
      wants={p.wants}
      changes={changes}
      timeZone={work.timeZone}
      today={work.today}
      first={connect === "shopify" && store ? { source: connect, store } : null}
    />
  );
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review"
      title="Where your numbers come from"
      actions={
        <>
          <a
            className="btn btn--second btn--small"
            href={paths.shop(slug, "review/sources/everything")}
            download
          >
            <Icon name="down" size={18} />
            Download everything
          </a>
          <ButtonLink look="second" small to={paths.shop(slug, "review/alerts")}>
            Alerts
          </ButtonLink>
        </>
      }
    >
      <Stack gap={[40, 60]}>
        {fresh && !fresh.trouble ? (
          <Note icon="check" title={`${w.SOURCE_NAMES[fresh.source]} is connected`}>
            <span>
              {fresh.lastAt === null
                ? "We are reading what is there. Then you look once at how we read it, and the rest comes in by itself."
                : fresh.waits.length > 0
                  ? "Look once at how we read it. From then on everything comes in by itself."
                  : "From now on everything comes in by itself, every hour."}
            </span>
          </Note>
        ) : null}
        <Table
          caption="Where your numbers come from"
          columns={[
            { name: "Source", width: "16%" },
            { name: "What it brings", width: "34%" },
            { name: "Now" },
            { name: "Last" },
            { name: <span className="sr-only">What you can do</span>, right: true },
          ]}
          rows={sourcesOf(p, slug, changes).map((s) => ({
            key: s.name,
            cells: [
              s.name,
              s.brings,
              <span key="now">{s.now}</span>,
              s.last,
              <span key="do">{s.action}</span>,
            ],
            phone: {
              title: s.name,
              sub: `${s.brings}${s.last ? `. ${s.last}` : ""}`,
              action: s.action ?? s.now,
            },
          }))}
        />
        {canAny ? byThemselves : null}
        <Stack gap={[8, 12]} as="section">
          <Title>One number, or the file?</Title>
          <Table
            caption="One number a week, or the file"
            columns={[
              { name: "", width: "28%" },
              { name: "One number a week", width: "38%" },
              { name: "The file" },
            ]}
            rows={(
              [
                ["What you kept", "About. We take the usual mix of your coffees", "To the dollar"],
                ["Days and hours", "No", "Yes"],
                ["Each coffee on its own", "No", "Yes"],
                ["Who comes back", "No", "Yes, if your store or register knows the name"],
                ["Takes", "One minute", "Three minutes"],
              ] as const
            ).map(([what, one, file]) => ({
              key: what,
              cells: [what, one, file],
              phone: {
                title: what,
                sub: `One number: ${one.charAt(0).toLowerCase()}${one.slice(1)}. The file: ${file.charAt(0).toLowerCase()}${file.slice(1)}`,
              },
            }))}
          />
          <Muted>A chart that needs the file is left out when there is none. We do not draw a guess.</Muted>
        </Stack>
        {changes ? (
          <Stack gap={[12, 16]} as="section">
            <Stack gap={4}>
              <Title>What a sale costs you there</Title>
              <Muted size={16}>
                On Hereabouts we know it to the cent. For your own places we need these numbers once.
              </Muted>
            </Stack>
            <RatesForm shop={slug} rates={p.rates} wholesale={p.wholesale} />
          </Stack>
        ) : null}
        {canAny ? null : byThemselves}
        {work.role === "owner" ? (
          <Stack gap={[6, 10]} as="section">
            <Title>Stuck?</Title>
            <div className="lined-toggle">
              <LetUsLook
                key={p.letInUntil}
                shop={slug}
                until={p.letInUntil}
                timeZone={work.timeZone}
                today={work.today}
              />
            </div>
          </Stack>
        ) : null}
        <P>
          Everything here is yours. Download it as spreadsheets whenever you like, also if you stop selling
          with us.
        </P>
      </Stack>
    </ShopPage>
  );
}
