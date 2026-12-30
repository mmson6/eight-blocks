import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http2, { type ServerHttp2Stream } from "node:http2";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { WalletCard } from "@eightblocks/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AppleWallet, makeAppleWallet } from "./apple-wallet";

// What we make has to be read by somebody who is not us: openssl looks at the signature, and unzip at the pack.

const folder = mkdtempSync(path.join(tmpdir(), "eb-wallet-"));
const at = (name: string) => path.join(folder, name);
const openssl = (...args: string[]) => execFileSync("openssl", args, { cwd: folder, stdio: "pipe" });
let settings: AppleWallet;

beforeAll(() => {
  // A house that vouches for others, like Apple's, and a certificate from it.
  openssl(
    ...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "house.key", "-out", "house.pem"],
    ...["-days", "30", "-subj", "/CN=A house that vouches/O=Pretend"],
    ...["-addext", "subjectAltName=IP:127.0.0.1"],
  );
  openssl(
    ...["req", "-newkey", "rsa:2048", "-nodes", "-keyout", "ours.key", "-out", "ours.csr"],
    ...["-subj", "/UID=pass.market.eightblocks.pickup/CN=Pass Type ID: pickup/OU=TEAM123456"],
  );
  openssl(
    ...["x509", "-req", "-in", "ours.csr", "-CA", "house.pem", "-CAkey", "house.key", "-out", "ours.pem"],
    ...["-days", "20", "-set_serial", "0x00c4a1b2d3e4f501"],
  );
  settings = {
    passType: "pass.market.eightblocks.pickup",
    teamId: "TEAM123456",
    // As it stands in a setting of one line.
    certificates:
      `${readFileSync(at("ours.pem"), "utf8")}${readFileSync(at("house.pem"), "utf8")}`.replaceAll(
        "\n",
        "\\n",
      ),
    privateKey: readFileSync(at("ours.key"), "utf8"),
  };
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const card: WalletCard = {
  serial: "0c1f6f0e-5a55-4f0b-9d3e-0d4d2f1f7a11",
  about: "Pick up at Blue Door Roasters",
  colors: { field: "#F2C6AE", ink: "#2A1710", soft: "#6B4636" },
  when: { key: "when", label: "Pick up", says: "Wed, Apr 21" },
  name: { key: "name", label: "Name", says: "José Ñandú" },
  at: { key: "at", label: "At", says: "Blue Door Roasters" },
  rows: [{ key: "open", label: "Wed, Apr 21", says: "10:00 am – 3:00 pm" }],
  behind: [{ key: "inside", label: "In the bag", says: "2 × Guji Hambela, 12 oz, whole beans" }],
  scan: { holds: "https://eightblocks.market/roaster/blue-door/counter?q=4711", below: "4711 · Paid" },
  near: { lat: 41.9287, lng: -87.7078, says: "Your coffee is at Blue Door Roasters" },
  picture: null,
  opens: "https://eightblocks.market/orders/EB-1042",
  until: new Date("2027-05-05T05:00:00Z"),
  isOver: false,
};
const asks = { at: "https://eightblocks.market/v1/wallet", word: "a-word-with-more-than-sixteen-letters" };
const now = new Date("2027-04-20T14:03:09Z");

const unpacked = async (one: WalletCard) => {
  const inside = mkdtempSync(path.join(folder, "card-"));
  writeFileSync(path.join(inside, "card.pkpass"), await makeAppleWallet(settings).appleFile(one, asks, now));
  execFileSync("unzip", ["-q", "card.pkpass"], { cwd: inside });
  const read = (name: string) => readFileSync(path.join(inside, name));
  return { inside, read, pass: JSON.parse(read("pass.json").toString("utf8")) as Record<string, unknown> };
};

describe("a card for Apple Wallet", () => {
  it("has a signature that somebody else can check, beside a list with a print of every file", async () => {
    const { inside, read } = await unpacked(card);
    const list = JSON.parse(read("manifest.json").toString("utf8")) as Record<string, string>;
    expect(Object.keys(list).sort()).toEqual([
      ...["icon.png", "icon@2x.png", "icon@3x.png", "logo.png", "logo@2x.png", "logo@3x.png", "pass.json"],
    ]);
    for (const [name, print] of Object.entries(list))
      expect(createHash("sha1").update(read(name)).digest("hex")).toBe(print);
    const said = execFileSync(
      "openssl",
      [
        ...["cms", "-verify", "-inform", "DER", "-in", "signature", "-content", "manifest.json", "-binary"],
        ...["-CAfile", at("house.pem"), "-purpose", "any", "-out", "checked"],
      ],
      { cwd: inside, stdio: "pipe" },
    );
    expect(String(said)).toBe("");
    expect(read("checked").equals(read("manifest.json"))).toBe(true);
    // Apple wants to know when it was signed.
    const facts = String(
      execFileSync("openssl", ["cms", "-cmsout", "-print", "-inform", "DER", "-in", "signature"], {
        cwd: inside,
      }),
    );
    expect(facts).toContain("signingTime");
    expect(facts).toMatch(/Apr 20 14:03:09 2027 GMT/);
    expect(facts).toContain("Pass Type ID: pickup");
    expect(facts).toContain("A house that vouches");
  });

  it("is not believed any more once a file has changed", async () => {
    const { inside, read } = await unpacked(card);
    writeFileSync(path.join(inside, "manifest.json"), `${read("manifest.json").toString("utf8")} `);
    expect(() =>
      execFileSync(
        "openssl",
        [
          ...["cms", "-verify", "-inform", "DER", "-in", "signature", "-content", "manifest.json", "-binary"],
          ...["-CAfile", at("house.pem"), "-purpose", "any"],
        ],
        { cwd: inside, stdio: "pipe" },
      ),
    ).toThrow(/verification failure/i);
  });

  it("says who, where and when, and where a phone asks for a newer one", async () => {
    const { pass } = await unpacked(card);
    expect(pass).toMatchObject({
      passTypeIdentifier: "pass.market.eightblocks.pickup",
      teamIdentifier: "TEAM123456",
      serialNumber: card.serial,
      webServiceURL: asks.at,
      authenticationToken: asks.word,
      backgroundColor: "rgb(242, 198, 174)",
      sharingProhibited: true,
      expirationDate: "2027-05-05T05:00:00Z",
      locations: [{ latitude: 41.9287, longitude: -87.7078 }],
      barcodes: [{ format: "PKBarcodeFormatQR", message: card.scan.holds, altText: "4711 · Paid" }],
      generic: {
        headerFields: [{ label: "PICK UP", value: "Wed, Apr 21" }],
        primaryFields: [{ label: "NAME", value: "José Ñandú" }],
      },
    });
    expect(pass).not.toHaveProperty("voided");
  });

  it("has no code any more when it is over", async () => {
    const { pass } = await unpacked({ ...card, isOver: true });
    expect(pass).toMatchObject({ voided: true });
    expect(pass).not.toHaveProperty("barcodes");
  });

  it("refuses a key that belongs to another certificate", () => {
    expect(() => makeAppleWallet({ ...settings, privateKey: readFileSync(at("house.key"), "utf8") })).toThrow(
      /does not belong/,
    );
    expect(() => makeAppleWallet({ ...settings, certificates: "nothing" })).toThrow(/no certificate/);
  });

  it("refuses papers that an iPhone would not take, before anybody presses a button", () => {
    const [ours, house] = ["ours.pem", "house.pem"].map((name) => readFileSync(at(name), "utf8"));
    expect(() => makeAppleWallet({ ...settings, certificates: `${ours}` })).toThrow(/WWDR, G4/);
    expect(() => makeAppleWallet({ ...settings, certificates: `${ours}${ours}` })).toThrow(/WWDR, G4/);
    expect(() => makeAppleWallet({ ...settings, certificates: `${ours}${house}` })).not.toThrow();
    expect(() => makeAppleWallet({ ...settings, passType: "pass.market.eightblocks.other" })).toThrow(
      /another APPLE_PASS_TYPE/,
    );
    expect(() => makeAppleWallet({ ...settings, teamId: "TEAM654321" })).toThrow(/another APPLE_TEAM_ID/);
  });
});

describe("news of a card", () => {
  it("goes to Apple with our certificate, and says when a phone has thrown it away", async () => {
    const heard: { path: string; topic: string; who: string; body: string }[] = [];
    const house = http2.createSecureServer({
      key: readFileSync(at("house.key")),
      cert: readFileSync(at("house.pem")),
      ca: readFileSync(at("house.pem")),
      requestCert: true,
      rejectUnauthorized: true,
    });
    house.on("stream", (stream: ServerHttp2Stream, headers) => {
      let body = "";
      stream.on("data", (part) => {
        body += String(part);
      });
      stream.on("end", () => {
        const path = String(headers[":path"]);
        const socket = stream.session?.socket as unknown as {
          getPeerCertificate(): { subject: { CN: string } };
        };
        heard.push({
          path,
          topic: String(headers["apns-topic"]),
          who: socket.getPeerCertificate().subject.CN,
          body,
        });
        const isGone = path.endsWith("/gone");
        stream.respond({ ":status": isGone ? 410 : path.endsWith("/busy") ? 503 : 200 });
        stream.end(isGone ? JSON.stringify({ reason: "Unregistered" }) : "");
      });
    });
    await new Promise<void>((ready) => house.listen(0, "127.0.0.1", ready));
    const { port } = house.address() as AddressInfo;
    try {
      const { tellApple } = makeAppleWallet(settings, {
        at: `https://127.0.0.1:${port}`,
        ca: readFileSync(at("house.pem"), "utf8"),
      });
      expect(await tellApple("abc")).toBe("told");
      expect(await tellApple("gone")).toBe("gone");
      await expect(tellApple("busy")).rejects.toThrow(/Apple push/);
    } finally {
      house.close();
    }
    expect(heard[0]).toEqual({
      path: "/3/device/abc",
      topic: "pass.market.eightblocks.pickup",
      who: "Pass Type ID: pickup",
      body: "{}",
    });
  });
});
