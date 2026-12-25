import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignIn } from "../../src/account/sign-in-form";
import { BarePage } from "../../src/frames/site";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = { title: "Sign in or join", robots: { index: false } };

/** Only a path of our own site. Nobody can send somebody elsewhere with a link to our sign-in page. */
const ownPath = (next: string | undefined): string =>
  next && /^\/(?![/\\])[^\s]*$/.test(next) && !next.startsWith("/signin") ? next : "/";

/** Sign in or join: the same button does both (Web 4.1, 4.2, 4.8, 4.11). */
export default async function SignInPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ next?: string; email?: string; again?: string }>;
}) {
  const q = await searchParams;
  const { me, signInWith } = await visitor();
  const next = ownPath(q.next);
  if (me) redirect(next);
  return (
    <BarePage>
      <SignIn next={next} email={q.email ?? ""} ways={signInWith} />
    </BarePage>
  );
}
