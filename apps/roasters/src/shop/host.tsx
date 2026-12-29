import { useEffect } from "react";
import { closeEverything } from "../kit/beside";
import { beat, keepAsking } from "./pulse";
import { useWhether } from "./shop";

/** Stands once in the app, above every page: it asks whether anything is new, as long as somebody works here. */
export function WorkHost() {
  const { shop } = useWhether();
  useEffect(() => {
    if (!shop) {
      beat.reset();
      return;
    }
    const end = keepAsking(shop);
    return () => {
      end();
      closeEverything();
    };
  }, [shop]);
  return null;
}
