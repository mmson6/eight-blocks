import type { MenuCoffee } from "../menu";
import type { Tx } from "../tx";
import type { PriceRow } from "./book";

// A coffee in the regular order of a café is sold out this week, or it does not come back at all: over for the season, or not on the price list anymore.

const isOver = (row: PriceRow | undefined, menu: readonly MenuCoffee[]): boolean => {
  if (!row) return true;
  // A blend is only made for businesses, as long as it stands on the list.
  if (row.productId === null) return false;
  const coffee = menu.find((c) => c.id === row.productId);
  return !coffee || coffee.status === "archived" || coffee.saleState === "season_over";
};

/** Which of these coffees do not come back by themselves. */
export async function whichAreOver(
  tx: Tx,
  shopId: string,
  rowIds: readonly string[],
): Promise<readonly string[]> {
  if (rowIds.length === 0) return [];
  const rows = await tx.wholesale.rows([shopId]);
  const menu = await tx.wholesale.menu([shopId]);
  return rowIds.filter((id) =>
    isOver(
      rows.find((r) => r.id === id),
      menu,
    ),
  );
}

type WithRows = { readonly shopId: string; readonly lines: readonly { readonly rowId: string }[] };
/** Nothing in this regular order comes back by itself. */
export async function isAllOver(tx: Tx, r: WithRows): Promise<boolean> {
  const ids = r.lines.map((l) => l.rowId);
  return ids.length > 0 && (await whichAreOver(tx, r.shopId, ids)).length === ids.length;
}

/** What is missing in this turn of a regular order: it is sold out, or over. */
export async function leftOutOf(
  tx: Tx,
  regular: WithRows,
  turn: Pick<WithRows, "lines">,
): Promise<readonly { readonly name: string; readonly isOver: boolean }[]> {
  const ids = regular.lines.map((l) => l.rowId).filter((id) => !turn.lines.some((l) => l.rowId === id));
  if (ids.length === 0) return [];
  const names = await tx.wholesale.names(ids);
  const over = await whichAreOver(tx, regular.shopId, ids);
  return ids.flatMap((id) => (names[id] ? [{ name: names[id], isOver: over.includes(id) }] : []));
}
