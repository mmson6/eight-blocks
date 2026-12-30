import type { ReactNode, Ref } from "react";

/** A page of our website inside of the app. */
export interface InsideProps {
  readonly url: string;
  /** The page asks for another one that is not ours: the website of a carrier, of the state. */
  readonly onOther: (url: string) => void;
  /** A file: a PDF, a table for the accountant. */
  readonly onFile: (url: string) => void;
  readonly onMove: (now: { readonly url: string; readonly canGoBack: boolean }) => void;
  readonly onLost: () => void;
  readonly waits: ReactNode;
  readonly page: Ref<InsidePage>;
}
export interface InsidePage {
  back(): void;
  again(): void;
}
