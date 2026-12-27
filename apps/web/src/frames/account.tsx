import { Icon, type IconName, Muted, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SignOut } from "../account/sign-out";
import { SignOutLine } from "../account/sign-out-line";
import { paths } from "../paths";
import { visitor } from "../server/visitor";
import { SitePage } from "./site";

export type AccountTab =
  "Details" | "Points" | "Coffee notes" | "Following" | "Addresses and cards" | "Emails" | "Bring a friend";
const TABS: readonly (readonly [AccountTab, string])[] = [
  ["Details", paths.account],
  ["Points", paths.points],
  ["Coffee notes", paths.notes],
  ["Following", paths.following],
  ["Addresses and cards", paths.addresses],
  ["Emails", paths.emails],
  ["Bring a friend", paths.invite],
];

/** The pages of an account: a menu beside them on a computer, and on a phone the first page is the menu. */
export async function AccountPage({
  on,
  here,
  title,
  sub,
  menu,
  wide,
  children,
}: {
  readonly on: AccountTab;
  /** Whoever has to sign in comes back here. */
  readonly here: string;
  readonly title: string;
  readonly sub?: ReactNode;
  /** On a phone this page is the menu, and has the person's name for its title. */
  readonly menu?: { readonly title: string; readonly sub: string };
  /** Two columns beside the menu. */
  readonly wide?: boolean;
  readonly children: ReactNode;
}) {
  const { me } = await visitor();
  if (!me) redirect(paths.signIn(here));
  return (
    <SitePage back={menu ? paths.home : paths.account}>
      <div className="account">
        <nav aria-label="Account" className="account__side on-computer">
          {TABS.map(([name, to]) => (
            <Link key={name} href={to} aria-current={name === on ? "page" : undefined}>
              {name}
            </Link>
          ))}
          {me.shops.map((s) => (
            <Link key={s.slug} href={paths.shop(s.slug)}>
              {w.shortShop(s.name)}
              <small>Your shop</small>
            </Link>
          ))}
          {me.businesses.map((b) => (
            <Link key={b.slug} href={paths.business(b.slug, "order")}>
              {b.name}
              <small>Your business</small>
            </Link>
          ))}
          {me.us ? <Link href={paths.admin()}>Admin</Link> : null}
          <SignOutLine />
        </nav>
        <div className={wide ? "account__main account__main--wide" : "account__main"}>
          <Stack gap={[8, 10]}>
            {menu ? (
              <div className="on-phone">
                <ToolTitle>{menu.title}</ToolTitle>
                <Muted size={16}>{menu.sub}</Muted>
              </div>
            ) : null}
            <ToolTitle {...(menu ? { className: "on-computer" } : {})}>{title}</ToolTitle>
            {sub ? <P size={17}>{sub}</P> : null}
          </Stack>
          {children}
        </div>
      </div>
    </SitePage>
  );
}

export interface MenuRow {
  readonly title: string;
  readonly sub: string;
  readonly to: string;
  readonly icon: IconName;
}
/** What the first page of the account shows on a phone, above the details. */
export const AccountMenu = ({ rows }: { readonly rows: readonly MenuRow[] }) => (
  <div className="on-phone">
    <Stack gap={24}>
      <nav aria-label="Account" className="account__menu">
        {rows.map((r) => (
          <Link key={r.title} href={r.to}>
            <Icon name={r.icon} size={22} />
            <span>
              <strong>{r.title}</strong>
              <small>{r.sub}</small>
            </span>
            <Icon name="next" size={18} />
          </Link>
        ))}
      </nav>
      <SignOut full />
    </Stack>
  </div>
);
