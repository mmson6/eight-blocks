"use client";

import type { Me } from "@hereabouts/contracts";
import { Button, ButtonLink, IconButton } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "../browser/sign-in";
import { paths } from "../paths";
import type { PlaceChoice } from "../place/cookie";
import { PlaceSheet } from "../place/place-sheet";

interface Props {
  readonly me: Me | null;
  readonly market: { readonly slug: string; readonly name: string };
  readonly place: PlaceChoice | null;
}

/** The website has no tab bar on a phone, tabs belong to the app. It has this menu (Web 1.20, 1.21). */
export function PhoneMenu({ me, market, place }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [choosing, setChoosing] = useState(false);
  const path = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page closes the menu
  useEffect(() => ref.current?.close(), [path]);
  const lines: [string, string, string?][] = [
    ["Roasters", paths.roasters(market.slug)],
    ["Coffee", paths.coffees(market.slug)],
    ...(me
      ? ([
          ["Orders", paths.orders, me.ordersOnTheWay > 0 ? `${me.ordersOnTheWay} on the way` : undefined],
          ["Following", paths.following, me.following > 0 ? String(me.following) : undefined],
          ["Account", paths.account],
        ] as [string, string, string?][])
      : ([
          ["How it works", paths.how],
          ["Help", paths.help],
        ] as [string, string][])),
  ];
  return (
    <>
      <IconButton icon="menu" label="Menu" onClick={() => ref.current?.showModal()} />
      <dialog ref={ref} className="menu" aria-label="Menu">
        <div className="head" style={{ paddingRight: 12 }}>
          <Link href="/" className="head__logo" onClick={() => ref.current?.close()}>
            <img src="/hereabouts-logo-horizontal.svg" alt="Hereabouts" width={130} height={24} />
          </Link>
          <IconButton icon="x" label="Close menu" onClick={() => ref.current?.close()} />
        </div>
        <div className="stack" style={{ flex: 1, padding: "12px 20px 32px", gap: 28 }}>
          <nav aria-label="Main">
            {lines.map(([name, to, more]) => (
              <Link key={name} className="menu__line" href={to} onClick={() => ref.current?.close()}>
                {name}
                {more ? <small>{more}</small> : null}
              </Link>
            ))}
            {me?.shops.map((s) => (
              <Link
                key={s.slug}
                className="menu__line"
                href={paths.shop(s.slug)}
                onClick={() => ref.current?.close()}
              >
                {w.shortShop(s.name)}
                <small>Your shop</small>
              </Link>
            ))}
            {me?.businesses.map((b) => (
              <Link
                key={b.slug}
                className="menu__line"
                href={paths.business(b.slug, "order")}
                onClick={() => ref.current?.close()}
              >
                {b.name}
                <small>Your business</small>
              </Link>
            ))}
            <button
              type="button"
              className="menu__line btn-bare"
              style={{ width: "100%" }}
              onClick={() => {
                ref.current?.close();
                setChoosing(true);
              }}
            >
              {place?.name ?? market.name}
              <small>Change</small>
            </button>
          </nav>
          <div className="stack" style={{ marginTop: "auto", gap: 12 }}>
            {me ? (
              <Button look="second" full onClick={() => void signOut("/")}>
                Sign out
              </Button>
            ) : (
              <>
                <ButtonLink to={paths.signIn(path)} full>
                  Sign in
                </ButtonLink>
                <ButtonLink to={paths.forRoasteries} look="second" full>
                  Run a roastery?
                </ButtonLink>
              </>
            )}
          </div>
        </div>
      </dialog>
      {choosing ? <PlaceSheet market={market} place={place} onClose={() => setChoosing(false)} /> : null}
    </>
  );
}
