import { useRouter } from "expo-router";
import { Button } from "../kit/button";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { paths } from "../paths";

/** "We know you already" (App 1.23): Apple or Google gave an address that has an account here, and could not prove that it is theirs. */
export function KnownSheet() {
  const router = useRouter();
  return (
    <Sheet title="We know you already">
      <T k="body" tone="soft">
        There is an account here with this address. Use it, so your orders and points stay in one place.
      </T>
      <Button
        onPress={() => {
          router.back();
          router.push(paths.signinEmail);
        }}
      >
        Email me a code
      </Button>
      <T k="note" tone="soft">
        After that you can add the other way under Settings, Sign-in.
      </T>
    </Sheet>
  );
}
