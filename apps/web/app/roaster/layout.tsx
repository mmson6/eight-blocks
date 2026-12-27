import type { Metadata } from "next";
import type { ReactNode } from "react";

/** The side of the shops is for their teams. No search engine needs it. */
export const metadata: Metadata = {
  title: { default: "Your shop", template: "%s | Eight Blocks" },
  robots: { index: false, follow: false },
};

export default function RoasterLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
