"use client";

import { listShopOrders, type OrdersShown, type WorkLine } from "@hereabouts/contracts";
import {
  Button,
  ButtonLink,
  Inline,
  Line,
  Lines,
  Muted,
  OnPhone,
  SearchBox,
  Stack,
  State,
  Table,
} from "@hereabouts/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { standOf } from "./line-words";

const KINDS: readonly (readonly [OrdersShown, string])[] = [
  ["open", "Open"],
  ["today", "Today"],
  ["next", "Next roast"],
  ["waiting", "Waiting for pickup"],
  ["to_ship", "To ship"],
  ["done", "Done"],
];

/** Orders by what has to happen with them (Web 7.7). */
export function OrdersPage({
  shop,
  today,
  show,
  q,
  counts,
  first,
  next,
}: {
  readonly shop: string;
  readonly today: string;
  readonly show: OrdersShown;
  readonly q: string;
  readonly counts: Readonly<Partial<Record<OrdersShown, number>>>;
  readonly first: readonly WorkLine[];
  readonly next: string | null;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState(q);
  const asked = useRef(q);
  useEffect(() => {
    const words = typed.trim();
    if (words === asked.current) return;
    const wait = setTimeout(() => {
      asked.current = words;
      router.replace(paths.shop(shop, "orders", words ? { q: words } : { show }), { scroll: false });
    }, 250);
    return () => clearTimeout(wait);
  }, [typed, shop, show, router]);

  // What was loaded after the first page. A new list starts without it.
  const [more, setMore] = useState<{
    readonly of: string;
    readonly lines: readonly WorkLine[];
    readonly next: string | null;
  }>();
  const key = `${show}/${q}/${first[0]?.number ?? ""}`;
  const added = more?.of === key ? more : undefined;
  const lines = [...first, ...(added?.lines ?? [])];
  const before = added ? added.next : next;
  const { busy, wrong, run } = useCall();
  const load = () =>
    run(async () => {
      const page = await askApi(listShopOrders, {
        params: { shop },
        query: { show, ...(q ? { q } : {}), ...(before ? { before } : {}) },
      });
      setMore({ of: key, lines: [...(added?.lines ?? []), ...page.orders], next: page.next });
    });

  const to = (o: WorkLine) => paths.shop(shop, `orders/${o.number}`);
  return (
    <Stack gap={20}>
      <SearchBox label="Name or order number" value={typed} onChange={setTyped} />
      <nav aria-label="Which orders" className="chips">
        {KINDS.map(([kind, name]) => (
          <Link
            key={kind}
            href={paths.shop(shop, "orders", kind === "open" ? {} : { show: kind })}
            aria-current={!q && kind === show ? "page" : undefined}
            className={`btn btn--small ${!q && kind === show ? "btn--chosen" : "btn--chip"}`}
            onClick={() => setTyped("")}
          >
            {name}
            {counts[kind] === undefined ? "" : ` · ${counts[kind]}`}
          </Link>
        ))}
      </nav>
      {lines.length === 0 ? (
        <Muted as="p" size={16}>
          {q
            ? `No order with “${q}”. Try the first name, or the number on the receipt.`
            : show === "done"
              ? "Nothing is finished yet."
              : "Nothing here right now."}
        </Muted>
      ) : (
        <>
          <OnPhone>
            <Lines label="Orders">
              {lines.map((o) => (
                <Line
                  key={o.number}
                  title={o.name}
                  sub={`${o.coffees}, ${lower(standOf(o, today).words)}`}
                  to={to(o)}
                >
                  <ButtonLink look="second" small to={to(o)} label={`Open ${o.number}, ${o.name}`}>
                    Open
                  </ButtonLink>
                </Line>
              ))}
            </Lines>
          </OnPhone>
          <div className="on-computer">
            <Table
              caption="Orders"
              columns={[
                { name: "Order", width: "13%" },
                { name: "Customer", width: "14%" },
                { name: "Coffee", width: "31%" },
                { name: "How", width: "9%" },
                { name: "Status", width: "21%" },
                { name: <span className="sr-only">Open</span> },
              ]}
              rows={lines.map((o) => {
                const stand = standOf(o, today);
                return {
                  key: o.number,
                  cells: [
                    <Inline key="n" to={to(o)}>
                      {o.number}
                    </Inline>,
                    <>
                      {o.name}
                      {o.isTest ? " (test)" : ""}
                    </>,
                    o.coffees,
                    o.get === "pickup" ? "Pickup" : "Ship",
                    <State key="s" {...(stand.tone ? { tone: stand.tone } : {})}>
                      {stand.words}
                    </State>,
                    <ButtonLink key="o" look="second" small to={to(o)} label={`Open ${o.number}, ${o.name}`}>
                      Open
                    </ButtonLink>,
                  ],
                };
              })}
            />
          </div>
        </>
      )}
      {before ? (
        <div>
          <Button look="second" small busy={busy} onClick={load}>
            Show more
          </Button>
        </div>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
