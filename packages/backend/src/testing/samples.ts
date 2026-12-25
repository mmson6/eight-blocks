// The invented shops of the designs. "Today" in every design is Thursday, April 15, 2027. The tests and the
// development server use them, so a page can be laid beside its design.

export const DESIGN_DAY = "2027-04-15T14:12:00Z"; // 9:12 am in Chicago

export interface SampleCoffee {
  readonly key: string;
  readonly name: string;
  readonly notes: readonly string[];
  readonly taste: "fruity_bright" | "chocolate_nutty" | "bold_dark";
  readonly roast: "light" | "medium" | "dark";
  readonly cents: number;
  readonly twoPounds?: number;
  /** Weekdays on which it is roasted. */
  readonly days: readonly number[];
  readonly ready?: { readonly bags: number; readonly on: string };
  readonly origin?: string;
  readonly producer?: string;
  readonly process?: string;
  readonly variety?: string;
  readonly grownAt?: string;
  readonly decaf?: boolean;
  readonly best?: readonly [number, number];
}

export interface SampleShop {
  readonly key: string;
  readonly name: string;
  readonly slug: string;
  readonly linkName: string;
  readonly legalName: string;
  readonly street: string;
  readonly postalCode: string;
  readonly neighborhood: string;
  readonly at: readonly [number, number];
  readonly phone: string;
  readonly story: string;
  readonly hours: readonly { readonly weekday: number; readonly opens: string; readonly closes: string }[];
  readonly roasts: readonly {
    readonly weekday: number;
    readonly closes: string;
    readonly daysBefore: number;
    readonly pickupAfter: number;
    readonly pickupFrom: string;
    readonly boxesAfter: number;
    readonly maxBags?: number;
  }[];
  readonly freeShippingFrom: number | null;
  readonly coffees: readonly SampleCoffee[];
}

const open = (weekdays: readonly number[], opens: string, closes: string) =>
  weekdays.map((weekday) => ({ weekday, opens, closes }));

export const BLUE_DOOR: SampleShop = {
  key: "blue_door",
  name: "Blue Door Roasters",
  slug: "blue-door",
  linkName: "bluedoor",
  legalName: "Blue Door Roasters LLC",
  street: "2451 N Milwaukee Ave",
  postalCode: "60647",
  neighborhood: "logan-square",
  at: [41.9264, -87.7003],
  phone: "(773) 555-0142",
  story:
    "Two people on Milwaukee Avenue. They roast twice a week on a 12-kilo drum roaster and keep the menu to six coffees.",
  hours: open([3, 4, 5, 6, 0], "08:00", "15:00"),
  roasts: [
    {
      weekday: 2,
      closes: "18:00",
      daysBefore: 1,
      pickupAfter: 1,
      pickupFrom: "10:00",
      boxesAfter: 1,
      maxBags: 60,
    },
    {
      weekday: 4,
      closes: "18:00",
      daysBefore: 1,
      pickupAfter: 1,
      pickupFrom: "10:00",
      boxesAfter: 1,
      maxBags: 60,
    },
  ],
  freeShippingFrom: 5000,
  coffees: [
    {
      key: "guji",
      name: "Ethiopia Guji Hambela",
      notes: ["jasmine", "peach", "black tea"],
      taste: "fruity_bright",
      roast: "light",
      cents: 2200,
      twoPounds: 5200,
      days: [2],
      origin: "Hambela, Guji, Ethiopia",
      producer: "Smallholders near Buku Abel",
      process: "Natural",
      variety: "74110, 74112",
      grownAt: "2,000 to 2,200 m",
      best: [7, 28],
    },
    {
      key: "rwanda",
      name: "Rwanda Nyamasheke",
      notes: ["orange", "black tea", "brown sugar"],
      taste: "fruity_bright",
      roast: "light",
      cents: 2300,
      days: [2],
      origin: "Nyamasheke, Rwanda",
      best: [7, 28],
    },
    {
      key: "house",
      name: "House Espresso",
      notes: ["dark chocolate", "cherry", "walnut"],
      taste: "bold_dark",
      roast: "dark",
      cents: 1800,
      twoPounds: 4200,
      days: [4],
      origin: "Brazil and Ethiopia",
      best: [7, 35],
    },
    {
      key: "brazil",
      name: "Brazil Cerrado",
      notes: ["hazelnut", "cocoa", "toffee"],
      taste: "chocolate_nutty",
      roast: "medium",
      cents: 1700,
      days: [4],
      origin: "Cerrado Mineiro, Brazil",
      best: [7, 35],
    },
    {
      key: "marcala",
      name: "Honduras Marcala",
      notes: ["honey", "almond", "plum"],
      taste: "chocolate_nutty",
      roast: "medium",
      cents: 2000,
      days: [2],
      ready: { bags: 4, on: "2027-04-13" },
      origin: "Marcala, Honduras",
      best: [7, 28],
    },
    {
      key: "decafp",
      name: "Decaf Peru Cajamarca",
      notes: ["caramel", "apple", "cocoa"],
      taste: "chocolate_nutty",
      roast: "medium",
      cents: 1900,
      days: [2],
      ready: { bags: 3, on: "2027-04-13" },
      origin: "Cajamarca, Peru",
      decaf: true,
      best: [5, 28],
    },
  ],
};

export const CEDAR: SampleShop = {
  key: "cedar",
  name: "Cedar & Sons Coffee",
  slug: "cedar-and-sons",
  linkName: "cedarsons",
  legalName: "Cedar & Sons Coffee Inc.",
  street: "1801 S Racine Ave",
  postalCode: "60608",
  neighborhood: "pilsen",
  at: [41.8579, -87.6563],
  phone: "(312) 555-0177",
  story: "A father and two sons in Pilsen. They roast on Fridays and mail the boxes the same afternoon.",
  hours: open([1, 2, 3, 4, 5, 6], "07:00", "16:00"),
  roasts: [
    {
      weekday: 5,
      closes: "18:00",
      daysBefore: 1,
      pickupAfter: 1,
      pickupFrom: "09:00",
      boxesAfter: 0,
      maxBags: 80,
    },
  ],
  freeShippingFrom: 5000,
  coffees: [
    {
      key: "pink",
      name: "Colombia Pink Bourbon",
      notes: ["raspberry", "cane sugar", "lime"],
      taste: "fruity_bright",
      roast: "light",
      cents: 2100,
      days: [5],
      origin: "Huila, Colombia",
      best: [7, 28],
    },
    {
      key: "tarrazu",
      name: "Costa Rica Tarrazú",
      notes: ["honey", "orange", "almond"],
      taste: "fruity_bright",
      roast: "medium",
      cents: 2200,
      days: [5],
      origin: "Tarrazú, Costa Rica",
      best: [7, 28],
    },
    {
      key: "decafc",
      name: "Decaf Colombia Huila",
      notes: ["caramel", "red apple", "cocoa"],
      taste: "chocolate_nutty",
      roast: "medium",
      cents: 2000,
      days: [5],
      origin: "Huila, Colombia",
      decaf: true,
      best: [5, 28],
    },
    {
      key: "perug",
      name: "Peru San Ignacio",
      notes: ["milk chocolate", "pecan", "fig"],
      taste: "chocolate_nutty",
      roast: "medium",
      cents: 2100,
      days: [5],
      origin: "San Ignacio, Peru",
      best: [7, 28],
    },
  ],
};

export const NORTH_BRANCH: SampleShop = {
  key: "north_branch",
  name: "North Branch Roasting",
  slug: "north-branch",
  linkName: "northbranch",
  legalName: "North Branch Roasting LLC",
  street: "4618 N Ravenswood Ave",
  postalCode: "60640",
  neighborhood: "ravenswood",
  at: [41.9665, -87.6742],
  phone: "(773) 555-0119",
  story: "Along the tracks in Ravenswood. One roast in the middle of the week, and a bar for tasting.",
  hours: open([1, 2, 3, 4, 5, 6], "07:00", "17:00"),
  roasts: [
    {
      weekday: 4,
      closes: "12:00",
      daysBefore: 1,
      pickupAfter: 1,
      pickupFrom: "09:00",
      boxesAfter: 1,
      maxBags: 70,
    },
  ],
  freeShippingFrom: 6000,
  coffees: [
    {
      key: "huehue",
      name: "Guatemala Huehuetenango",
      notes: ["cocoa", "orange", "almond"],
      taste: "chocolate_nutty",
      roast: "medium",
      cents: 1900,
      days: [4],
      ready: { bags: 6, on: "2027-04-14" },
      origin: "Huehuetenango, Guatemala",
      best: [7, 28],
    },
    {
      key: "nyeri",
      name: "Kenya Nyeri AA",
      notes: ["blackcurrant", "grapefruit"],
      taste: "fruity_bright",
      roast: "light",
      cents: 2400,
      days: [4],
      origin: "Nyeri, Kenya",
      best: [7, 28],
    },
    {
      key: "yirg",
      name: "Ethiopia Yirgacheffe",
      notes: ["lemon", "bergamot", "honey"],
      taste: "fruity_bright",
      roast: "light",
      cents: 2300,
      days: [4],
      origin: "Yirgacheffe, Ethiopia",
      best: [7, 28],
    },
    {
      key: "chiapas",
      name: "Mexico Chiapas",
      notes: ["walnut", "baker’s chocolate"],
      taste: "bold_dark",
      roast: "dark",
      cents: 2000,
      days: [4],
      origin: "Chiapas, Mexico",
      best: [7, 35],
    },
  ],
};

/** City areas of the sample shops, with their middle. */
export const NEIGHBORHOODS = [
  { slug: "logan-square", name: "Logan Square", at: [41.9287, -87.7077], zip: "60647" },
  { slug: "avondale", name: "Avondale", at: [41.9389, -87.7111], zip: "60618" },
  { slug: "pilsen", name: "Pilsen", at: [41.8564, -87.6563], zip: "60608" },
  { slug: "ravenswood", name: "Ravenswood", at: [41.9689, -87.6741], zip: "60640" },
  { slug: "lincoln-park", name: "Lincoln Park", at: [41.9214, -87.6513], zip: "60614" },
  { slug: "wicker-park", name: "Wicker Park", at: [41.9088, -87.6796], zip: "60622" },
] as const;
