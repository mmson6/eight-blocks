import { getApplePass } from "@eightblocks/contracts";
import { ask } from "../../../../src/server/api";
import { fileFor } from "../../../../src/server/csv";

/** The pickup as a card for Apple Wallet (App 5.10). An iPhone and a Mac open the file by themselves, and ask whether they shall keep it. */
export async function GET(request: Request, { params }: { readonly params: Promise<{ number: string }> }) {
  const { number } = await params;
  return fileFor(request, async () => {
    const { file } = await ask(getApplePass, { params: { number: decodeURIComponent(number) } });
    return new Response(new Uint8Array(Buffer.from(file, "base64")), {
      headers: {
        "content-type": "application/vnd.apple.pkpass",
        "content-disposition": `attachment; filename="${number.replace(/[^\w-]+/g, "")}.pkpass"`,
        "cache-control": "no-store",
      },
    });
  });
}
