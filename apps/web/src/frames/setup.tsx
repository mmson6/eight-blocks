import type { Work } from "@hereabouts/contracts";
import { Muted, P, Stack, ToolTitle, Wrap } from "@hereabouts/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { OursBand } from "./ours-band";
import { ShopPage } from "./shop";

/** While a shop gets ready there is one way through, and no menu beside it. */
export const gettingReady = (work: Work): boolean =>
  work.status === "page_only" || work.status === "onboarding";

/**
 * A page of getting ready (Web 6.5 to 6.9, 6.21). A shop that is open comes back to three of them: for a new license, a
 * new agreement or another bank. There they stand inside its own frame.
 */
export function SetupPage({
  work,
  title,
  sub,
  back,
  children,
}: {
  readonly work: Work;
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  /** Where an open shop came from. */
  readonly back?: string;
  readonly children: ReactNode;
}) {
  if (!gettingReady(work)) {
    return (
      <ShopPage work={work} {...(back === undefined ? {} : { back })} title={title} sub={sub}>
        <div className="setup-inside">{children}</div>
      </ShopPage>
    );
  }
  return (
    <>
      <header className="setup-head">
        <Wrap max={860}>
          <div className="row row--between">
            <Link
              href={paths.shop(work.slug, "open")}
              className="head__logo"
              aria-label="Hereabouts, all steps"
            >
              <img src="/hereabouts-logo-horizontal.svg" alt="" width={141} height={26} />
            </Link>
            <Muted>{work.name}</Muted>
          </div>
        </Wrap>
      </header>
      <main id="main" className="setup-main">
        <Wrap max={860}>
          <Stack gap={[20, 28]}>
            <OursBand work={work} />
            <Stack gap={8}>
              <ToolTitle>{title}</ToolTitle>
              {sub ? <P>{sub}</P> : null}
            </Stack>
            {children}
          </Stack>
        </Wrap>
      </main>
    </>
  );
}
