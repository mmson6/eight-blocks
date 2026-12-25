"use client";

import { listingSeen } from "@hereabouts/contracts";
import { type ReactNode, useEffect, useRef } from "react";
import { askApi } from "../browser/api";

const tell = (slug: string, kind: "view" | "outbound_click" | "directions_click", from?: string) =>
  askApi(listingSeen, { params: { listing: slug }, body: { kind, ...(from ? { from } : {}) } }).catch(
    () => undefined,
  );

/** Counts one view. Bots do not run this, so they are not counted. */
export function ListingSeen({ slug }: { readonly slug: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void tell(slug, "view", document.referrer);
  }, [slug]);
  return null;
}

/** A link to the roastery's own site. We count it, because the owner wants to know how many we send. */
export const OutLink = ({
  slug,
  to,
  children,
}: {
  readonly slug: string;
  readonly to: string;
  readonly children: ReactNode;
}) => (
  <a
    className="link"
    href={to}
    rel="noopener"
    style={{ fontSize: 16 }}
    onClick={() => void tell(slug, "outbound_click")}
  >
    {children}
  </a>
);
