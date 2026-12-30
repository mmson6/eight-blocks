import "@fontsource-variable/instrument-sans";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { CatchUp } from "../src/browser/catch-up";
import { EARLY } from "../src/browser/early-script";
import { WatchMistakes } from "../src/browser/watch-mistakes";
import { NONCE_HEADER } from "../src/content-policy";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.WEB_URL ?? "http://localhost:3000"),
  title: { default: "Eight Blocks: fresh coffee from local roasters", template: "%s | Eight Blocks" },
  description:
    "Fresh coffee from roasters near you. Every bag shows the day it was roasted, or the day it will be. Pick it up nearby or have it shipped.",
  openGraph: { siteName: "Eight Blocks", type: "website", images: ["/pictures/trio.jpg"] },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FFFFFF" };

export default async function RootLayout({ children }: { readonly children: ReactNode }) {
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  return (
    // The app for roasteries marks its pages here before React comes (in-app.css).
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* A browser hides the word from scripts, so React finds none where the server wrote one. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          // biome-ignore lint/security/noDangerouslySetInnerHtml: our own lines, and nothing of anybody in them
          dangerouslySetInnerHTML={{ __html: EARLY }}
        />
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
        <WatchMistakes />
        <CatchUp />
      </body>
    </html>
  );
}
