import { type Licenses, LicensesPage } from "@eightblocks/phone/screens/licenses";
import { paths } from "../paths";

/** The list is large, so it is read only when somebody opens this page. `pnpm run licenses` makes it. */
export const LicensesScreen = () => (
  <LicensesPage
    all={require("../../assets/licenses.json") as Licenses}
    here={paths.licenses}
    home={paths.shopAt("help")}
  />
);
