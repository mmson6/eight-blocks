import ours from "../../../name.json";

// Where our apps are in the stores. The addresses stand in name.json, and as long as they are empty no page and no letter speaks of an app.

type Stores = Readonly<Record<"customers" | "roasters", { readonly ios: string; readonly android: string }>>;
export interface StoreLink {
  readonly name: string;
  readonly to: string;
}

export const storeLinks = (app: keyof Stores, stores: Stores = ours.stores): readonly StoreLink[] =>
  [
    { name: "For iPhone and iPad", to: stores[app].ios },
    { name: "For Android", to: stores[app].android },
  ].filter((x) => x.to !== "");
