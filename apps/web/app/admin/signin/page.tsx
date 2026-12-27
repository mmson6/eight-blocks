import { amIOneOfUs } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BarePage } from "../../../src/frames/site";
import { OurSignIn } from "../../../src/ours/sign-in";
import { paths } from "../../../src/paths";
import { ask } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

/** Web 10.18. Everybody can open this page. It says nothing about who is on the list. */
export default async function Page({ searchParams }: { readonly searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const to = next && /^\/admin(\/[\w./-]*)?(\?[\w=&%.-]*)?$/.test(next) ? next : paths.admin();
  const { me } = await visitor();
  const us = me ? (await ask(amIOneOfUs, {})).us : null;
  if (us?.passkey === "shown") redirect(to);
  return (
    <BarePage>
      <OurSignIn
        next={to}
        me={me && { email: me.email, name: us?.name ?? null }}
        passkey={us ? (us.passkey as "none" | "asked") : null}
      />
    </BarePage>
  );
}
