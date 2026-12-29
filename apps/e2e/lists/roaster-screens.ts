// Every screen of the app for roasteries in the design (docs/DESIGN.md, "The app for roasteries"). The tests in roasters/ say which of them they
// have seen. Where a phone and a tablet have the same page, the number stands for both.

export const ROASTER_SCREENS = [{ id: "2.1", name: "Today, a roast day" }] as const satisfies readonly {
  readonly id: string;
  readonly name: string;
  readonly not?: string;
}[];
export type RoasterScreenId = (typeof ROASTER_SCREENS)[number]["id"];
