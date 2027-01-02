import { dropPhone } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { auth } from "@eightblocks/phone/api/auth";
import { forgetPerson } from "./whose";

/** First the phone gets no more notices of this account, then the server ends it here. Without a signal nothing happens, and it says so. */
export async function signOut(): Promise<void> {
  await ask(dropPhone, {}).catch(() => undefined);
  await auth("/sign-out", {});
  await forgetPerson();
}
