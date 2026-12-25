"use client";

import { Button, ButtonLink, P, Stack, ToolTitle } from "@hereabouts/ui";

/** Our mistake (Web 11.6). We get an alarm, the visitor gets a way on. */
export default function ErrorPage({ reset }: { readonly error: Error; readonly reset: () => void }) {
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
