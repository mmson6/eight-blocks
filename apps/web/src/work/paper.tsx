import { ButtonLink } from "@eightblocks/ui";
import type { ReactNode } from "react";
import { PrintPage } from "./buttons";

/** Something to print. On the screen a bar with two buttons stands over it, on paper nothing. */
export const PaperPage = ({ back, children }: { readonly back: string; readonly children: ReactNode }) => (
  <main id="main" className="paper-page">
    <style>{"@page { margin: 0.6in; }"}</style>
    <div className="paper-page__bar">
      <ButtonLink look="second" small to={back}>
        Back
      </ButtonLink>
      <PrintPage small>Print</PrintPage>
    </div>
    <div className="paper-page__sheet">{children}</div>
  </main>
);
