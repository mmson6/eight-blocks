"use client";

import { listingSeen } from "@hereabouts/contracts";
import { type ReactNode, useEffect, useRef } from "react";
import { askApi } from "../browser/api";
import { sentByUs } from "./sent-by-us";

type Kind = "view" | "outbound_click" | "directions_click" | "nearby_roastery_click";
const tell = (slug: string, kind: Kind, from?: string) =>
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
    href={sentByUs(to)}
    rel="noopener"
    style={{ fontSize: 16 }}
    onClick={() => void tell(slug, "outbound_click")}
  >
    {children}
  </a>
);

/** Around roasters that sell here. How many go on to one of them is what we tell a roastery that has not joined (Web 10.11). */
export const GoesNearby = ({ slug, children }: { readonly slug: string; readonly children: ReactNode }) => (
  // biome-ignore lint/a11y/noStaticElementInteractions: the links inside are what somebody presses, this only counts
  // biome-ignore lint/a11y/useKeyWithClickEvents: a key on a link is a click, too
  <div
    onClick={(e) => {
      if ((e.target as HTMLElement).closest("a")) void tell(slug, "nearby_roastery_click");
    }}
  >
    {children}
  </div>
);
