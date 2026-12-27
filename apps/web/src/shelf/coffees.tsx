"use client";

import { type CoffeeLine, sortCoffees } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Icon,
  IconButton,
  Lines,
  Muted,
  OnComputer,
  OnPhone,
  Photo,
  Row,
  Stack,
  State,
  Table,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { ReadyBags } from "./ready-bags";
import { daysShort, mainSize, SHOWN, type Shown, standOf } from "./shelf-words";

const fits = (c: CoffeeLine, show: Shown): boolean =>
  show === "all"
    ? c.status !== "archived"
    : show === "archived"
      ? c.status === "archived"
      : show === "drafts"
        ? c.status === "draft"
        : show === "ready"
          ? c.sizes.some((s) => s.ready)
          : c.status === "published" && c.saleState === "on_sale";

const readyWords = (c: CoffeeLine): string =>
  c.sizes
    .flatMap((s) =>
      s.ready ? [`${w.count(s.ready.bags, "bag")}, roasted ${w.monthDay(s.ready.roastedOn)}`] : [],
    )
    .join("; ");

/** Every coffee of the shop, in the order of its page (Web 8.1). */
export function Coffees({
  shop,
  today,
  coffees,
  show,
  leads,
  weType,
  seesNumbers,
  openReady,
  readyDays,
}: {
  readonly shop: string;
  readonly today: string;
  readonly coffees: readonly CoffeeLine[];
  readonly show: Shown;
  readonly leads: boolean;
  /** One of us types the shop in for its owner (Web 10.23). */
  readonly weType: boolean;
  readonly seesNumbers: boolean;
  readonly openReady: boolean;
  /** A ready bag is sold so many days after its roast. */
  readonly readyDays: number;
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [sorting, setSorting] = useState(false);
  const lines = coffees.filter((c) => fits(c, show));
  const to = (c: CoffeeLine) =>
    leads
      ? paths.shop(shop, c.kind === "set" ? `coffees/sets/${c.id}` : `coffees/${c.id}`)
      : paths.shop(shop, `coffees/${c.id}/sold-out`);
  const action = (c: CoffeeLine) => (
    <ButtonLink look="second" small to={to(c)} label={`${leads ? "Edit" : "Sold out?"} ${c.name}`}>
      {leads ? "Edit" : "Sold out?"}
    </ButtonLink>
  );
  const pick = (id: string, on: boolean) => setChosen(on ? [...chosen, id] : chosen.filter((x) => x !== id));

  if (sorting) {
    return (
      <SortCoffees
        shop={shop}
        coffees={coffees.filter((c) => c.status === "published")}
        others={coffees.filter((c) => c.status !== "published").map((c) => c.id)}
        onDone={() => {
          setSorting(false);
          router.refresh();
        }}
      />
    );
  }

  const label = sizeOfList(lines);
  const more = (
    <Row gap={8} wrap>
      <ButtonLink
        look={chosen.length > 0 ? "ink" : "second"}
        small
        to={paths.shop(shop, "coffees/change", { ids: chosen.join(",") })}
      >
        {chosen.length > 0 ? `Change ${chosen.length}` : "Change several"}
      </ButtonLink>
      <ButtonLink look="second" small to={paths.shop(shop, "coffees/sets")}>
        Make a set
      </ButtonLink>
      <ButtonLink look="second" small to={paths.shop(shop, "coffees/things")}>
        Other things
      </ButtonLink>
    </Row>
  );
  return (
    <Stack gap={20}>
      <Row between wrap gap={14}>
        <nav aria-label="Which coffees" className="chips">
          {SHOWN.map(([key, name]) => {
            const n = coffees.filter((c) => fits(c, key)).length;
            return (
              <Link
                key={key}
                href={paths.shop(shop, "coffees", key === "all" ? {} : { show: key })}
                aria-current={show === key ? "page" : undefined}
                className={`btn btn--small ${show === key ? "btn--chosen" : "btn--chip"}`}
              >
                {key === "all" || (n > 0 && key !== "on_sale") ? `${name}, ${n}` : name}
              </Link>
            );
          })}
        </nav>
        {leads ? <OnComputer>{more}</OnComputer> : null}
      </Row>
      {lines.length === 0 ? (
        <Nothing shop={shop} show={show} leads={leads} weType={weType} />
      ) : (
        <Table
          caption="Coffees"
          columns={[
            ...(leads ? [{ name: <span className="sr-only">Choose</span>, width: "34px" }] : []),
            { name: "Coffee" },
            { name: "Roasts" },
            { name: label, right: true },
            ...(seesNumbers ? [{ name: "You keep", right: true }] : []),
            { name: "Ready now" },
            { name: "Status" },
            { name: <span className="sr-only">Change it</span> },
          ]}
          rows={lines.map((c) => {
            const size = mainSize(c);
            const stand = standOf(c);
            const name = (
              <span key="span" className="with-photo">
                <Photo photo={c.photo} name="" height={46} width={36} decorative />
                <span className="stack">
                  <Text strong>{c.name}</Text>
                  <Muted size={14}>
                    {c.kind === "set"
                      ? "A set"
                      : c.notes.length > 0
                        ? c.notes.join(", ")
                        : "No tasting notes"}
                  </Muted>
                </span>
              </span>
            );
            return {
              key: c.id,
              phone: {
                title: (
                  <Link href={to(c)} className="with-photo">
                    <Photo photo={c.photo} name="" height={46} width={36} decorative />
                    <span className="stack">
                      <span>{c.name}</span>
                      <Muted size={14}>
                        {[
                          daysShort(c.days),
                          size ? w.price(size.cents) : null,
                          size?.keeps ? `you keep ${w.usd(size.keeps.again)}` : null,
                          size?.keeps && stand.tone === "good"
                            ? null
                            : stand.words.charAt(0).toLowerCase() + stand.words.slice(1),
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </Muted>
                    </span>
                  </Link>
                ),
                action: action(c),
              },
              cells: [
                ...(leads
                  ? [
                      <Check
                        key="pick"
                        aria-label={`Choose ${c.name}`}
                        checked={chosen.includes(c.id)}
                        onChange={(e) => pick(c.id, e.target.checked)}
                      >
                        {null}
                      </Check>,
                    ]
                  : []),
                name,
                daysShort(c.days),
                size ? w.price(size.cents) : "Not set",
                ...(seesNumbers ? [size?.keeps ? w.usd(size.keeps.again) : ""] : []),
                readyWords(c),
                <State key="state" {...(stand.tone ? { tone: stand.tone } : {})}>
                  {stand.words}
                </State>,
                action(c),
              ],
            };
          })}
        />
      )}
      {leads && show === "all" && lines.length > 1 ? (
        <Stack gap={10}>
          {seesNumbers ? (
            <Muted as="p" size={14}>
              “You keep” is for somebody we brought who buys again, after beans, bag and fees. Your own
              customers leave you more.
            </Muted>
          ) : null}
          <div>
            <Button look="quiet" small onClick={() => setSorting(true)}>
              <Icon name="drag" size={18} />
              Change the order on your page
            </Button>
          </div>
        </Stack>
      ) : null}
      {leads ? <OnPhone>{more}</OnPhone> : null}
      {openReady ? <ReadyBags shop={shop} today={today} coffees={coffees} days={readyDays} /> : null}
    </Stack>
  );
}

/** Most shops sell one size. Then the column says it. */
function sizeOfList(coffees: readonly CoffeeLine[]): string {
  const labels = new Set(coffees.flatMap((c) => mainSize(c)?.label ?? []));
  const [one] = labels;
  return labels.size === 1 && one ? one : "Price";
}

function Nothing({
  shop,
  show,
  leads,
  weType,
}: {
  readonly shop: string;
  readonly show: Shown;
  readonly leads: boolean;
  readonly weType: boolean;
}) {
  if (show !== "all") {
    const words = {
      on_sale: "Nothing is on sale right now.",
      ready: "No bag is on the shelf. Roasted extra? Put it here.",
      drafts: "No drafts.",
      archived: "Nothing is archived.",
    } as const;
    return (
      <Muted as="p" size={16}>
        {words[show]}
      </Muted>
    );
  }
  return (
    <Stack gap={14}>
      <Muted as="p" size={16}>
        No coffee yet.{" "}
        {!leads
          ? ""
          : weType
            ? "Take the price list from the wall, and add the first one."
            : "Bring them all in at once, or add the first one by hand. It takes three minutes."}
      </Muted>
      {leads ? (
        <Row gap={10} wrap>
          {weType ? null : (
            <ButtonLink to={paths.shop(shop, "coffees/import")}>Bring in my coffees</ButtonLink>
          )}
          <ButtonLink look={weType ? "main" : "second"} to={paths.shop(shop, "coffees/new")}>
            Add one by hand
          </ButtonLink>
        </Row>
      ) : null}
    </Stack>
  );
}

/** Up, down, or drag with a mouse. It counts when it is saved. */
function SortCoffees({
  shop,
  coffees,
  others,
  onDone,
}: {
  readonly shop: string;
  readonly coffees: readonly CoffeeLine[];
  readonly others: readonly string[];
  readonly onDone: () => void;
}) {
  const [ids, setIds] = useState(coffees.map((c) => c.id));
  const [held, setHeld] = useState<string | null>(null);
  const { busy, wrong, run } = useCall();
  const put = (id: string, at: number) => {
    if (at < 0 || at >= ids.length) return;
    const rest = ids.filter((x) => x !== id);
    setIds([...rest.slice(0, at), id, ...rest.slice(at)]);
  };
  const save = () =>
    run(async () => {
      await askApi(sortCoffees, { params: { shop }, body: { ids: [...ids, ...others] } });
      onDone();
    });
  return (
    <Stack gap={20} className="narrow-tool">
      <Muted as="p" size={16}>
        People see your coffees in this order. Put the one you are proud of first.
      </Muted>
      <Lines label="The order on your page">
        {ids.map((id, i) => {
          const c = coffees.find((x) => x.id === id);
          return c ? (
            <li
              key={id}
              draggable
              className={held === id ? "is-held" : undefined}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setHeld(id);
              }}
              onDragEnd={() => setHeld(null)}
              onDragOver={(e) => {
                e.preventDefault();
                if (held && held !== id) put(held, i);
              }}
            >
              <span className="rows__words">
                <span className="with-photo">
                  <Photo photo={c.photo} name="" height={46} width={36} decorative />
                  <Text strong>{c.name}</Text>
                </span>
              </span>
              <IconButton
                icon="up"
                label={`Move ${c.name} up`}
                disabled={i === 0}
                onClick={() => put(id, i - 1)}
              />
              <IconButton
                icon="down"
                label={`Move ${c.name} down`}
                disabled={i === ids.length - 1}
                onClick={() => put(id, i + 1)}
              />
            </li>
          ) : null;
        })}
      </Lines>
      <Wrong>{wrong}</Wrong>
      <Row gap={12} wrap>
        <Button busy={busy} onClick={save}>
          Save the order
        </Button>
        <Button look="second" onClick={onDone}>
          Cancel
        </Button>
      </Row>
    </Stack>
  );
}
