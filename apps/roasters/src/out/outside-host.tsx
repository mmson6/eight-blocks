import { useIconMenu } from "./icon-menu";
import { useOutsideIsRight } from "./keep";

/** Stands once in the app: what it leaves on the phone when it is closed, and the way back in from there. */
export function OutsideHost() {
  useOutsideIsRight();
  useIconMenu();
  return null;
}
