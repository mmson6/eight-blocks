import { Icon, IconButton, Wrap } from "@hereabouts/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { BagBar } from "../bag/bag-bar";
import { BagButton } from "../bag/bag-button";
import { paths } from "../paths";
import { PlaceButton } from "../place/place-button";
import { type Visitor, visitor } from "../server/visitor";
import { PhoneMenu } from "./phone-menu";

export type Tab = "Roasters" | "Coffee" | "Orders" | "How it works";

/** The wordmark is outlined artwork. Never type it in a font (docs/DESIGN.md). */
export const Logo = () => (
  <Link href="/" className="head__logo">
    <img src="/hereabouts-logo-horizontal.svg" alt="Hereabouts" width={141} height={26} />
  </Link>
);

function NavLink({ to, on, children }: { to: string; on: boolean; children: ReactNode }) {
  return (
    <Link className="head__link" href={to} aria-current={on ? "page" : undefined}>
      <span>{children}</span>
    </Link>
  );
}

export function Header({
  who,
  on,
  back,
}: {
  readonly who: Visitor;
  readonly on?: Tab | undefined;
  /** On a phone an arrow before the logo: to the page above this one. */
  readonly back?: string | undefined;
}) {
  const { me, market, isOpen } = who;
  return (
    <>
      {who.banner ? <div className="banner">{who.banner}</div> : null}
      {who.closed ? (
        <div className="banner">
          Closed for a moment: we take no new orders. Your bag stays as it is, and pickups go on.
        </div>
      ) : null}
      <header className="head">
        <span className="head__start">
          {back ? <IconButton icon="back" label="Back" to={back} className="head__back on-phone" /> : null}
          <Logo />
        </span>
        <nav aria-label="Main" className="head__nav">
          {isOpen ? (
            <>
              <NavLink to={paths.roasters(market.slug)} on={on === "Roasters"}>
                Roasters
              </NavLink>
              <NavLink to={paths.coffees(market.slug)} on={on === "Coffee"}>
                Coffee
              </NavLink>
            </>
          ) : null}
          {me && isOpen ? (
            <NavLink to={paths.orders} on={on === "Orders"}>
              Orders
            </NavLink>
          ) : (
            <NavLink to={paths.how} on={on === "How it works"}>
              How it works
            </NavLink>
          )}
        </nav>
        <div className="head__side">
          {isOpen ? (
            <>
              <span className="on-computer">
                <PlaceButton market={market} place={who.place} className="head__link btn-bare">
                  <span>
                    <Icon name="pin" size={18} stroke={1.6} />
                    {who.place?.name ?? market.name}
                  </span>
                </PlaceButton>
              </span>
              <Link className="icon-btn" href={paths.search(market.slug)} aria-label="Search">
                <Icon name="search" size={22} />
              </Link>
              <BagButton first={who.bags} />
              <span className="on-phone">
                <PhoneMenu me={me} market={market} place={who.place} />
              </span>
            </>
          ) : null}
          <span className={isOpen ? "on-computer" : undefined}>
            {me ? (
              <Link href={paths.account} aria-label="Your account" className="head__me">
                {(me.name || me.email).charAt(0).toUpperCase()}
              </Link>
            ) : (
              <NavLink to={paths.signIn()} on={false}>
                Sign in
              </NavLink>
            )}
          </span>
        </div>
      </header>
    </>
  );
}

export const Footer = ({
  market,
  moreCities = false,
  isOpen = true,
}: {
  readonly market: { readonly name: string };
  /** There is another one to choose. */
  readonly moreCities?: boolean;
  /** Before the first city opens there is nothing to sell or to buy yet. */
  readonly isOpen?: boolean;
}) => (
  <footer className="foot">
    {isOpen ? (
      <>
        <Link href={paths.forRoasteries}>For roasteries</Link>
        <Link href={paths.business()}>For offices</Link>
      </>
    ) : null}
    <Link href={paths.how}>How it works</Link>
    <Link href={paths.help}>Help</Link>
    <Link href={paths.terms}>Terms</Link>
    <Link href={paths.privacy}>Privacy</Link>
    <Link href={paths.refunds}>Refunds</Link>
    {moreCities ? (
      <Link href={paths.cities} aria-label={`${market.name}, choose another city`}>
        {market.name}
      </Link>
    ) : (
      <span>{market.name}</span>
    )}
  </footer>
);

/** A page of the shop: header, a picture over the whole width if there is one, content, footer. */
export async function SitePage({
  on,
  back,
  hero,
  max,
  wide,
  bagBar,
  children,
}: {
  readonly on?: Tab;
  readonly back?: string;
  readonly hero?: ReactNode;
  readonly max?: number;
  /** The page brings its own margins. */
  readonly wide?: boolean;
  /** On a phone the way to the bag stays in view. */
  readonly bagBar?: boolean;
  readonly children: ReactNode;
}) {
  const who = await visitor();
  return (
    <>
      <Header who={who} on={on} back={back} />
      {hero}
      {wide ? (
        <main id="main" style={{ display: "contents" }}>
          {children}
        </main>
      ) : (
        <main id="main" className={hero ? "main main--hero" : "main"}>
          <Wrap {...(max ? { max } : {})}>{children}</Wrap>
        </main>
      )}
      <Footer market={who.market} moreCities={who.moreCities} isOpen={who.isOpen} />
      {bagBar ? <BagBar first={who.bags} /> : null}
    </>
  );
}

/** A page with one thing to do: only the logo above it. */
export async function BarePage({ max, children }: { readonly max?: number; readonly children: ReactNode }) {
  const who = await visitor();
  return (
    <>
      <header className="head bare-head">
        <Logo />
      </header>
      <main
        id="main"
        className="bare"
        style={max ? ({ "--bare": `${max}px` } as React.CSSProperties) : undefined}
      >
        <div>{children}</div>
      </main>
      <Footer market={who.market} moreCities={who.moreCities} isOpen={who.isOpen} />
    </>
  );
}
