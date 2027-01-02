import { Button } from "@eightblocks/phone/kit/button";
import { useGoInstead } from "@eightblocks/phone/kit/go";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { paths } from "../paths";

/** "We know you already" (App 1.23): Apple or Google gave an address that has an account here, and could not prove that it is theirs. */
export function KnownSheet() {
  const goInstead = useGoInstead();
  return (
    <Sheet title="We know you already">
      <T k="body" tone="soft">
        There is an account here with this address. Use it, so your orders and points stay in one place.
      </T>
      <Button onPress={() => goInstead(paths.signinEmail)}>Email me a code</Button>
      <T k="note" tone="soft">
        After that you can add the other way under Settings, Sign-in.
      </T>
    </Sheet>
  );
}
