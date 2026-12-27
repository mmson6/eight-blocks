"use client";

import { SearchBox } from "@eightblocks/ui";
import { useTyped } from "../browser/use-typed";
import { paths } from "../paths";

/** Looks while somebody types. The words stand in the address, so a search can be sent to a friend. */
export function SearchField({ market, first }: { readonly market: string; readonly first: string }) {
  const { typed, setTyped } = useTyped(first, (words) => paths.search(market, words || undefined));
  return (
    <SearchBox
      label="Search coffee and roasters"
      value={typed}
      onChange={setTyped}
      autoFocus={first === ""}
    />
  );
}
