import { redirect } from "next/navigation";
import { paths } from "../../../../../src/paths";

/** Our answer to a question of the shop. The app for roasteries shows it by itself, and here it stands with everything else they asked us. */
export default function AnswerToShopPage() {
  redirect(paths.talk);
}
