"use client";

import { Button, ButtonLink, P, Stack, ToolTitle } from "@hereabouts/ui";
import { DOWN } from "../src/down";

/** Our mistake: one page, or everything (Web 11.6). We get an alarm, the visitor gets a way on. */
export default function ErrorPage({
  error,
  reset,
}: {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}) {
  if (error.digest === DOWN) return <WeAreDown />;
  return (
    <>
      <header className="head bare-head">
        {/* A full load: whatever broke starts fresh. */}
        <a href="/" className="head__logo">
          <img src="/hereabouts-logo-horizontal.svg" alt="Hereabouts" width={141} height={26} />
        </a>
      </header>
      <main id="main" className="bare">
        <Stack gap={24}>
          <Stack gap={12}>
            <ToolTitle>This did not load.</ToolTitle>
            <P size={17}>
              That is our mistake, and we already know about it. Your bag and your orders are safe.
            </P>
          </Stack>
          <Button full onClick={reset}>
            Try again
          </Button>
          <ButtonLink to="/" look="second" full>
            Go to the first page
          </ButtonLink>
        </Stack>
      </main>
    </>
  );
}

/** The address of this page stays, so "Try again" asks for the same one. */
function WeAreDown() {
  return (
    <main id="main" className="down">
      <img src="/hereabouts-logo-horizontal.svg" alt="Hereabouts" width={152} height={28} />
      <ToolTitle>Hereabouts is not working right now</ToolTitle>
      <P>
        We know and are fixing it. If you already ordered, your order is safe. For a pickup today, show the
        roaster your receipt email.
      </P>
      <div>
        <Button look="second" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </div>
    </main>
  );
}
