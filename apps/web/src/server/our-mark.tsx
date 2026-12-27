import "server-only";
import { ImageResponse } from "next/og";
import { logoWidth } from "../frames/logo";
import { drawing } from "./our-files";

// Where an SVG is not enough. Each is made once, while the website is built.

/** The logo above every email, three times as large as it is shown. White around it, because some programs turn a page dark. */
export async function emailLogo(): Promise<Response> {
  const size = { width: logoWidth(72), height: 72 };
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#FFFFFF" }}>
      <img src={await drawing("eightblocks-logo-horizontal.svg")} alt="" {...size} />
    </div>,
    // Its address stays when the logo changes, so nobody keeps it for longer than a day.
    { ...size, headers: { "cache-control": "public, max-age=86400" } },
  );
}

/** What stands on the first screen of a phone. It fills the whole square, because the phone rounds the corners itself. */
export async function appIcon(width: number): Promise<Response> {
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#2F6FB5" }}>
      <img src={await drawing("eightblocks-app-icon.svg")} alt="" width={width} height={width} />
    </div>,
    { width, height: width },
  );
}
