import "@fontsource-variable/instrument-sans";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Hereabouts",
  // Staging only. Real titles and descriptions come with the first real pages.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="shell site-header">
          {/* The wordmark is outlined artwork. Never retype it in a font (docs/DESIGN.md). */}
          <img src="/hereabouts-logo-horizontal.svg" alt="Hereabouts" width={151} height={28} />
        </header>
        <main className="shell">{children}</main>
      </body>
    </html>
  );
}
