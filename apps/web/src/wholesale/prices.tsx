"use client";

import {
  addWholesaleCoffee,
  removeWholesaleCoffee,
  saveWholesalePrices,
  type WholesalePrices,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Field,
  Icon,
  Muted,
  P,
  Row,
  Select,
  Sheet,
  Stack,
  State,
  Table,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { centsOf, inField } from "../numbers/typed";
import { paths } from "../paths";

type PriceRow = WholesalePrices["rows"][number];
/** More than these have no room beside each other. */
const COLUMNS = 3;
const PRICE = "A price for 5 lb, like 62.00";

export function PriceList({ shop, page: p }: { readonly shop: string; readonly page: WholesalePrices }) {
  const [edits, setEdits] = useState<PriceRow | null>(null);
  const ownOf = (rowId: string, accountId: string) =>
    p.own.find((o) => o.rowId === rowId && o.accountId === accountId)?.priceCents ?? null;
  // Whoever has a price of their own stands first.
  const accounts = [...p.accounts].sort(
    (a, b) =>
      Number(p.own.some((o) => o.accountId === b.id)) - Number(p.own.some((o) => o.accountId === a.id)) ||
      a.name.localeCompare(b.name),
  );
  const wide = accounts.length <= COLUMNS;
  /** What this account pays. A blend of somebody else is not there for them. */
  const pays = (r: PriceRow, accountId: string): string =>
    r.onlyFor !== null && r.onlyFor !== accountId ? "" : w.usd(ownOf(r.id, accountId) ?? r.priceCents ?? 0);
  return (
    <Stack gap={20}>
      {p.rows.length === 0 ? (
        <P>Put your coffees on the list with a price for 5 lb. Until then nobody can order.</P>
      ) : (
        <Table
          caption="Wholesale prices"
          columns={[
            { name: "Coffee", width: "25%" },
            { name: "5 lb, list price", right: true, width: "14%" },
            ...(wide
              ? accounts.map((a) => ({ name: a.name, right: true, width: "15%" }))
              : [{ name: "Prices of their own", width: "30%" }]),
            { name: "On the list", width: "13%" },
            { name: <span className="sr-only">Change it</span>, right: true },
          ]}
          rows={p.rows.map((r) => {
            const list = r.priceCents === null ? "Private" : w.usd(r.priceCents);
            const own = accounts.flatMap((a) => {
              const price = ownOf(r.id, a.id);
              return price === null ? [] : [`${a.name} ${w.usd(price)}`];
            });
            const state = r.isGone ? "Sold out" : r.onlyFor ? "One account" : "Yes";
            const edit = (
              <Button key="e" look="second" small onClick={() => setEdits(r)} aria-label={`Edit ${r.name}`}>
                Edit
              </Button>
            );
            return {
              key: r.id,
              cells: [
                r.name,
                list,
                ...(wide ? accounts.map((a) => pays(r, a.id)) : [own.join(", ")]),
                <State key="s" {...(r.isGone ? { tone: "look" } : r.onlyFor ? {} : { tone: "good" })}>
                  {state}
                </State>,
                edit,
              ],
              phone: {
                title: r.name,
                sub: r.onlyFor
                  ? `Only for ${own[0] ?? "one account"}`
                  : [r.isGone ? "Sold out" : null, ...own].filter(Boolean).join(". "),
                value: r.onlyFor ? null : list,
                action: edit,
              },
            };
          })}
        />
      )}
      {p.rows.some((r) => r.priceCents !== null) ? (
        <div>
          <ButtonLink look="second" small to={paths.shop(shop, "wholesale/prices/print")}>
            <Icon name="down" size={18} />
            One-page price list, PDF
          </ButtonLink>
        </div>
      ) : null}
      <Muted size={14} as="p">
        A new price counts for new orders. What is placed already keeps its own, and a regular order takes the
        new one with its next email.
      </Muted>
      {edits ? (
        <EditRow
          key={edits.id}
          shop={shop}
          row={edits}
          accounts={edits.onlyFor ? accounts.filter((a) => a.id === edits.onlyFor) : accounts}
          ownOf={(accountId) => ownOf(edits.id, accountId)}
          onClose={() => setEdits(null)}
        />
      ) : null}
    </Stack>
  );
}

function EditRow({
  shop,
  row: r,
  accounts,
  ownOf,
  onClose,
}: {
  readonly shop: string;
  readonly row: PriceRow;
  readonly accounts: WholesalePrices["accounts"];
  readonly ownOf: (accountId: string) => number | null;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [list, setList] = useState(r.priceCents === null ? "" : inField(r.priceCents));
  const [own, setOwn] = useState<Readonly<Record<string, string>>>(
    Object.fromEntries(
      accounts.map((a) => {
        const price = ownOf(a.id);
        return [a.id, price === null ? "" : inField(price)];
      }),
    ),
  );
  const done = () => {
    onClose();
    router.refresh();
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const prices: { rowId: string; accountId: string | null; priceCents: number | null }[] = [];
    if (r.onlyFor === null) {
      const price = centsOf(list);
      if (!price) return setWrong(`${PRICE}.`);
      if (price !== r.priceCents) prices.push({ rowId: r.id, accountId: null, priceCents: price });
    }
    for (const a of accounts) {
      const typed = (own[a.id] ?? "").trim();
      const price = typed === "" ? null : centsOf(typed);
      if ((typed !== "" && !price) || (r.onlyFor !== null && price === null))
        return setWrong(`${a.name}: ${PRICE.charAt(0).toLowerCase()}${PRICE.slice(1)}.`);
      if (price !== ownOf(a.id)) prices.push({ rowId: r.id, accountId: a.id, priceCents: price });
    }
    if (prices.length === 0) return onClose();
    void run(async () => {
      await askApi(saveWholesalePrices, { params: { shop }, body: { prices } });
      done();
    });
  };
  const remove = () =>
    void run(async () => {
      await askApi(removeWholesaleCoffee, { params: { shop, id: r.id } });
      done();
    });
  return (
    <Sheet title={r.name} onClose={onClose} width={520}>
      <form noValidate onSubmit={save}>
        <Stack gap={18}>
          {r.onlyFor === null ? (
            <Field
              label="5 lb, list price"
              inputMode="decimal"
              value={list}
              onChange={(e) => {
                setList(e.target.value);
                setWrong("");
              }}
            />
          ) : null}
          {accounts.map((a) => (
            <Field
              key={a.id}
              label={a.name}
              optional={r.onlyFor === null}
              inputMode="decimal"
              placeholder={r.onlyFor === null ? "List price" : ""}
              value={own[a.id] ?? ""}
              onChange={(e) => {
                setOwn({ ...own, [a.id]: e.target.value });
                setWrong("");
              }}
            />
          ))}
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy}>
              Save
            </Button>
            <Button look="danger" busy={busy} onClick={remove}>
              Take it off the list
            </Button>
          </Row>
          <Muted size={14}>
            Orders that are placed keep a coffee that you take off. Regular orders go on without it.
          </Muted>
        </Stack>
      </form>
    </Sheet>
  );
}

/** A coffee of the shop, or a blend that only one account gets. */
export function AddCoffee({ shop, page: p }: { readonly shop: string; readonly page: WholesalePrices }) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState<"coffee" | "blend">(p.more.length > 0 ? "coffee" : "blend");
  const [coffeeId, setCoffeeId] = useState(p.more[0]?.id ?? "");
  const [accountId, setAccountId] = useState(p.accounts[0]?.id ?? "");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  // After one was added the list of the others is shorter.
  const coffee = p.more.some((m) => m.id === coffeeId) ? coffeeId : (p.more[0]?.id ?? "");
  const mayBlend = p.accounts.length > 0;
  if (p.more.length === 0 && !mayBlend) return null;
  const save = (event: FormEvent) => {
    event.preventDefault();
    const priceCents = centsOf(price);
    if (what === "blend" && !name.trim()) return setWrong("What is the blend called?");
    if (!priceCents) return setWrong(`${PRICE}.`);
    void run(async () => {
      await askApi(addWholesaleCoffee, {
        params: { shop },
        body:
          what === "coffee"
            ? { what, coffeeId: coffee, priceCents }
            : { what, name: name.trim(), accountId, priceCents },
      });
      setOpen(false);
      setName("");
      setPrice("");
      router.refresh();
    });
  };
  return (
    <>
      <Button small onClick={() => setOpen(true)}>
        <Icon name="plus" size={18} />
        Add a coffee
      </Button>
      {open ? (
        <Sheet title="Add a coffee" onClose={() => setOpen(false)} width={520}>
          <form noValidate onSubmit={save}>
            <Stack gap={18}>
              {p.more.length > 0 && mayBlend ? (
                <Choices
                  name="what"
                  legend="What is it?"
                  value={what}
                  onChange={(v) => {
                    setWhat(v);
                    setWrong("");
                  }}
                  options={[
                    {
                      value: "coffee",
                      title: "A coffee of your shop",
                      detail: "Everybody on the list can order it",
                    },
                    { value: "blend", title: "A blend for one account", detail: "Nobody else sees it" },
                  ]}
                />
              ) : null}
              {what === "coffee" ? (
                <Select
                  label="Coffee"
                  value={coffee}
                  onChange={(e) => setCoffeeId(e.target.value)}
                  options={p.more.map((m) => ({ value: m.id, label: m.name }))}
                />
              ) : (
                <>
                  <Field
                    label="Name of the blend"
                    maxLength={100}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setWrong("");
                    }}
                  />
                  <Select
                    label="Who gets it"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    options={p.accounts.map((a) => ({ value: a.id, label: a.name }))}
                  />
                </>
              )}
              <Field
                label="Price for 5 lb"
                inputMode="decimal"
                value={price}
                onChange={(e) => {
                  setPrice(e.target.value);
                  setWrong("");
                }}
              />
              <Wrong>{wrong}</Wrong>
              <div>
                <Button type="submit" busy={busy}>
                  Add it
                </Button>
              </div>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
