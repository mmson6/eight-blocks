import "@fontsource-variable/instrument-sans";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { WatchMistakes } from "../src/browser/watch-mistakes";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.WEB_URL ?? "http://localhost:3000"),
  title: { default: "Eight Blocks: fresh coffee from local roasters", template: "%s | Eight Blocks" },
  description:
    "Fresh coffee from roasters near you. Every bag shows the day it was roasted, or the day it will be. Pick it up nearby or have it shipped.",
  openGraph: { siteName: "Eight Blocks", type: "website", images: ["/pictures/trio.jpg"] },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FFFFFF" };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
        <WatchMistakes />
      </body>
    </html>
  );
}
