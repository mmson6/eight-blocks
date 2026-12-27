import { createHmac } from "node:crypto";
import { NotSigned } from "@eightblocks/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeResendLetters } from "./resend-letters";

/** The example of Svix (https://docs.svix.com/receiving/verifying-payloads/how-manual). */
const EXAMPLE = {
  secret: "whsec_plJ3nmyCDGBKInavdOK15jsl",
  body: '{"event_type":"ping","data":{"success":true}}',
  id: "msg_loFOjxBNrRLzqYUf",
  at: "1731705121",
  signature: "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=",
};
const at = (seconds: number) => () => new Date((Number(EXAMPLE.at) + seconds) * 1000);
const box = (webhook = EXAMPLE.secret, seconds = 10) =>
  makeResendLetters({ key: "re_1", webhook }, at(seconds));

describe("a message from the mail company", () => {
  it("is known by its signature", async () => {
    // It is about something else, but it is theirs.
    expect(await box().readNews(EXAMPLE.body, EXAMPLE)).toBeNull();
    expect(await box(`whsec_AAAA ${EXAMPLE.secret}`).readNews(EXAMPLE.body, EXAMPLE)).toBeNull();
    const several = { ...EXAMPLE, signature: `v1,bm9wZQ== ${EXAMPLE.signature} v2,bm9wZQ==` };
    expect(await box().readNews(EXAMPLE.body, several)).toBeNull();
  });
  it("is not taken with another text, another secret, no signature, or late", async () => {
    const no = (b: ReturnType<typeof box>, body: string, signed = EXAMPLE) =>
      expect(b.readNews(body, signed)).rejects.toThrow(NotSigned);
    await no(box(), EXAMPLE.body.replace("true", "false"));
    await no(box("whsec_AAAA"), EXAMPLE.body);
    await no(box(), EXAMPLE.body, { ...EXAMPLE, signature: "" });
    await no(box(), EXAMPLE.body, { ...EXAMPLE, id: "msg_other" });
    await no(box(EXAMPLE.secret, 301), EXAMPLE.body);
    await no(box(), EXAMPLE.body, { ...EXAMPLE, at: "soon" });
  });
});

describe("what it is about", () => {
  const news = (event: unknown) => {
    const body = JSON.stringify(event);
    const secret = Buffer.from(EXAMPLE.secret.replace("whsec_", ""), "base64");
    const signed = createHmac("sha256", secret)
      .update(`${EXAMPLE.id}.${EXAMPLE.at}.${body}`)
      .digest("base64");
    return box().readNews(body, { ...EXAMPLE, signature: `v1,${signed}` });
  };
  const data = { email_id: "56761188", to: ["Blue Door <blue-door@costs.example>"] };
  it("knows a letter, also a hidden copy", async () => {
    expect(
      await news({ type: "email.received", data: { ...data, received_for: ["x@costs.example"] } }),
    ).toEqual({
      kind: "letter",
      id: "56761188",
      to: ["blue-door@costs.example", "x@costs.example"],
    });
  });
  it("knows an email that came back, and does not give up on a full mailbox", async () => {
    const bounced = (type: string) => news({ type: "email.bounced", data: { ...data, bounce: { type } } });
    expect(await bounced("Permanent")).toEqual({ kind: "came_back", ref: "56761188" });
    expect(await bounced("Temporary")).toBeNull();
    expect(await news({ type: "email.suppressed", data })).toEqual({ kind: "came_back", ref: "56761188" });
    expect(await news({ type: "email.complained", data })).toEqual({ kind: "spam", ref: "56761188" });
    expect(await news({ type: "email.opened", data })).toBeNull();
  });
});

describe("a letter", () => {
  const asked: string[] = [];
  const answers = (list: Readonly<Record<string, unknown>>) => {
    asked.length = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(String(url));
      const found = list[String(url).replace("https://api.resend.com", "")];
      if (found instanceof Uint8Array) return new Response(found as Uint8Array<ArrayBuffer>);
      return found === undefined ? new Response("{}", { status: 404 }) : Response.json(found);
    });
  };
  afterEach(() => vi.unstubAllGlobals());

  it("has a sender with a name, and papers", async () => {
    answers({
      "/emails/receiving/m1": {
        from: "orders@midwest.example",
        headers: { from: '"Midwest Green" <orders@midwest.example>' },
        attachments: [
          {
            id: "a1",
            filename: "invoice.pdf",
            content_type: "application/pdf; name=x",
            content_disposition: "attachment",
            size: 9,
          },
          { id: "a2", filename: null, content_type: "image/png", content_disposition: "inline", size: 700 },
        ],
      },
    });
    expect(await box().open("m1")).toEqual({
      from: "Midwest Green",
      address: "orders@midwest.example",
      papers: [
        { id: "a1", name: "invoice.pdf", type: "application/pdf", size: 9, isInline: false },
        { id: "a2", name: "", type: "image/png", size: 700, isInline: true },
      ],
    });
    expect(await box().open("gone")).toBeNull();
  });
  it("gives a paper from the address that runs out, and none that is too large", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.7");
    answers({
      "/emails/receiving/m1/attachments/a1": { download_url: "https://cdn.example/a1", size: 8 },
      "/emails/receiving/m1/attachments/big": { download_url: "https://cdn.example/a1", size: 80 },
      "/emails/receiving/m1/attachments/liar": { download_url: "https://cdn.example/a1", size: 3 },
      "https://cdn.example/a1": pdf,
    });
    expect(await box().paper("m1", "a1", 10)).toEqual(pdf);
    // What they say about its size may be wrong. We count, too.
    expect(await box().paper("m1", "liar", 7)).toBeNull();
    expect(await box().paper("m1", "big", 10)).toBeNull();
    expect(await box().paper("m1", "gone", 10)).toBeNull();
    expect(asked.filter((u) => u.includes("cdn"))).toHaveLength(2);
  });
});
