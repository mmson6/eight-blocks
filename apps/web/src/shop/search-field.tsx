"use client";

import { SearchBox } from "@hereabouts/ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { paths } from "../paths";

/** Looks while somebody types. The words stand in the address, so a search can be sent to a friend. */
export function SearchField({ market, first }: { readonly market: string; readonly first: string }) {
  const router = useRouter();
  const [typed, setTyped] = useState(first);
  const asked = useRef(first);
  useEffect(() => {
    const words = typed.trim();
    if (words === asked.current) return;
    const wait = setTimeout(() => {
      asked.current = words;
      router.replace(paths.search(market, words || undefined), { scroll: false });
    }, 250);
    return () => clearTimeout(wait);
  }, [typed, market, router]);
  return (
    <SearchBox
      label="Search coffee and roasters"
      value={typed}
      onChange={setTyped}
      autoFocus={first === ""}
    />
  );
}
