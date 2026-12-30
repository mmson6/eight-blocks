import { T } from "@eightblocks/phone/kit/text";
import { Pane } from "../kit/pane";
import { Hint } from "../kit/parts";
import { paths } from "../paths";
import { useTablet } from "../shop/tablet";

/** On a tablet of the shop nobody signs it out by mistake: whoever leads the shop does it with their own phone (12.15). */
export function SignThisOutPage() {
  const what = useTablet()?.kind === "phone" ? "phone" : "tablet";
  return (
    <Pane title={`Sign this ${what} out`} home={paths.shop} gap={14}>
      <T k="body" tone="soft">
        {`An owner or a manager does it on their own phone: press the name of the shop, then “Tablets”, then this ${what}, and “Sign it out”.`}
      </T>
      <Hint icon="lock">
        {`Then no name of a customer is left on it. To use it again, somebody adds it once more with the code that it shows.`}
      </Hint>
    </Pane>
  );
}
