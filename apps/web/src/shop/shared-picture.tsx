import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE } from "../server/public-site";

// The picture of a link that somebody sends to a friend (App 9.17, ARCHITECTURE.md, "Being found"). 1200 by 630: the bag, the
// name, the next roast.

const SIZE = { width: 1200, height: 630 };
const INK = "#1E2226";
const MUTED = "#5E656C";
const BLUE = "#2F6FB5";

// Each names its folder. With the folder left open, all our source would travel to the server, too.
const asset = (name: string) => readFile(join(process.cwd(), "assets", name));
const shown = (name: string) => readFile(join(process.cwd(), "public", name));
let parts: Promise<readonly [regular: Buffer, bold: Buffer, logo: string]> | null = null;
const ours = () => {
  parts ??= Promise.all([
    asset("InstrumentSans-Regular.woff"),
    asset("InstrumentSans-SemiBold.woff"),
    shown("hereabouts-logo-horizontal.svg").then(
      (svg) => `data:image/svg+xml;base64,${svg.toString("base64")}`,
    ),
  ]);
  return parts;
};

/** The photo as part of the picture. Without one, or when it does not come in time, the words take the whole width. */
async function photoOf(url: string | null): Promise<string | null> {
  if (!url) return null;
  // One of our own pictures.
  if (/^\/pictures\/[a-z]+\.jpg$/.test(url)) {
    return `data:image/jpeg;base64,${(await shown(url)).toString("base64")}`;
  }
  const from = /^https?:/.test(url) ? url : `${process.env.API_URL ?? SITE}${url}`;
  const answer = await fetch(from, { signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!answer?.ok) return null;
  const type = answer.headers.get("content-type") ?? "";
  if (!/^image\/(jpeg|png)/.test(type)) return null;
  return `data:${type};base64,${Buffer.from(await answer.arrayBuffer()).toString("base64")}`;
}

export interface SharedPicture {
  readonly photo: string | null;
  readonly title: string;
  readonly sub: string | null;
  /** In blue at the bottom: "Next roast Tue, Apr 20". */
  readonly line: string | null;
}

export async function sharedPicture(p: SharedPicture): Promise<Response> {
  const [[regular, bold, logo], photo] = await Promise.all([ours(), photoOf(p.photo)]);
  const long = p.title.length > 34;
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#FFFFFF", color: INK }}>
      {photo ? <img src={photo} alt="" width={540} height={630} style={{ objectFit: "cover" }} /> : null}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
          padding: "56px 60px",
        }}
      >
        <img src={logo} alt="" width={216} height={40} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{ fontSize: long ? 54 : 66, lineHeight: 1.08, letterSpacing: "-0.02em", fontWeight: 600 }}
          >
            {p.title}
          </div>
          {p.sub ? (
            <div style={{ marginTop: 20, fontSize: 32, lineHeight: 1.3, color: MUTED }}>{p.sub}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", fontSize: 32, fontWeight: 600, color: BLUE }}>{p.line ?? ""}</div>
      </div>
    </div>,
    {
      ...SIZE,
      fonts: [
        { name: "Instrument Sans", data: regular, weight: 400 },
        { name: "Instrument Sans", data: bold, weight: 600 },
      ],
      // After a roast the address of the picture is another one, so nobody shares a day that is over.
      headers: { "cache-control": "public, max-age=3600" },
    },
  );
}
