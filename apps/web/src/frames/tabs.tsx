"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

/** The pages that belong together. On a phone they are one line that scrolls, and the open one is always in sight. */
export function Tabs({
  label,
  tabs,
  open,
}: {
  readonly label: string;
  readonly tabs: readonly { readonly name: string; readonly to: string }[];
  /** The address of the open one. */
  readonly open: string;
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const line = nav.current;
    const now = line?.querySelector<HTMLElement>(`a[href="${CSS.escape(open)}"]`);
    if (!line || !now || line.scrollWidth <= line.clientWidth) return;
    line.scrollLeft = now.offsetLeft - (line.clientWidth - now.offsetWidth) / 2;
  }, [open]);
  return (
    <nav ref={nav} aria-label={label} className="tabs">
      {tabs.map((t) => (
        <Link key={t.to} href={t.to} aria-current={t.to === open ? "page" : undefined}>
          <span>{t.name}</span>
        </Link>
      ))}
    </nav>
  );
}
