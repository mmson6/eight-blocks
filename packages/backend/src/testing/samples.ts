import type { CoffeeColor } from "@eightblocks/core";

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
  /** The field in the designs of the app, where the shop chose another one than the taste gives. */
  readonly color?: CoffeeColor;
  readonly best?: readonly [number, number];
  readonly brew?: {
    readonly method: "v60" | "espresso";
    readonly coffee: number;
    readonly water: number;
    readonly celsius: number;
    readonly steps: readonly {
      readonly at_s: number;
      readonly pour_to_g: number | null;
      readonly text: string;
    }[];
  };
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
  /** Pictures of the place, the first one on top of its page. */
  readonly pictures?: readonly string[];
  /** Their roaster: pounds in the largest and in the smallest batch. */
  readonly machine?: { readonly name: string; readonly largestLb: number; readonly smallestLb: number };
  readonly team: readonly {
    readonly name: string;
    readonly email: string;
    readonly role: "owner" | "manager" | "staff" | "accountant";
  }[];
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
  pictures: ["storefront", "tray"],
  machine: { name: "Probat P12", largestLb: 24, smallestLb: 5 },
  team: [
    { name: "Ana Reyes", email: "ana@bluedoorroasters.example", role: "owner" },
    { name: "Mia Okafor", email: "mia@bluedoorroasters.example", role: "manager" },
    { name: "Jamie Ruiz", email: "jamie@bluedoorroasters.example", role: "staff" },
  ],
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
      brew: {
        method: "v60",
        coffee: 15,
        water: 250,
        celsius: 95,
        steps: [
          { at_s: 0, pour_to_g: 45, text: "Pour 45 g and stir once" },
          { at_s: 40, pour_to_g: 150, text: "Pour slowly to 150 g" },
          { at_s: 80, pour_to_g: 250, text: "Pour to 250 g" },
          { at_s: 165, pour_to_g: null, text: "Done. Swirl and wait two minutes" },
        ],
      },
    },
    {
      key: "rwanda",
      color: "rust",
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
      color: "straw",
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
  team: [{ name: "Theo Cedar", email: "theo@cedarandsons.example", role: "owner" }],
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
      color: "cocoa",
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
  team: [{ name: "Nora Lind", email: "nora@northbranch.example", role: "owner" }],
  coffees: [
    {
      key: "huehue",
      color: "caramel",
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
      color: "cinnamon",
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
  { slug: "humboldt-park", name: "Humboldt Park", at: [41.9029, -87.7213], zip: "60651" },
  { slug: "river-north", name: "River North", at: [41.8925, -87.6341], zip: "60654" },
  { slug: "oak-park", name: "Oak Park", at: [41.885, -87.7845], zip: "60302", town: "Oak Park" },
] as const satisfies readonly {
  slug: string;
  name: string;
  at: readonly [number, number];
  zip: string;
  town?: string;
}[];

/** A ZIP code far from here, for "We are not near you yet" (Web 1.25). */
export const FAR_AWAY = { zip: "53202", city: "Milwaukee", region: "WI", at: [43.0506, -87.8967] } as const;

/** A roastery that has not joined, with what is publicly known about it. */
export interface SampleListing {
  readonly name: string;
  readonly slug: string;
  readonly neighborhood: string;
  readonly at: readonly [number, number];
  readonly street: string;
  readonly postalCode: string;
  readonly website?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly prices?: readonly [number, number];
  readonly sellsOnline: boolean;
  readonly freeShippingFrom?: number;
  readonly checkedOn: string;
  readonly hours?: readonly { readonly weekday: number; readonly opens: string; readonly closes: string }[];
}

export const LISTINGS: readonly SampleListing[] = [
  {
    name: "Palmer Street Coffee",
    slug: "palmer-street-coffee",
    neighborhood: "logan-square",
    at: [41.9215, -87.7051],
    street: "2912 W Palmer St",
    postalCode: "60647",
    sellsOnline: false,
    checkedOn: "2027-04-05",
  },
  {
    name: "Boulevard Roasting",
    slug: "boulevard-roasting",
    neighborhood: "logan-square",
    at: [41.9287, -87.6906],
    street: "2658 N Kedzie Blvd",
    postalCode: "60647",
    website: "https://boulevard-roasting.example",
    prices: [1800, 2200],
    sellsOnline: true,
    checkedOn: "2027-04-05",
  },
  {
    name: "Kedzie Roasting Works",
    slug: "kedzie-roasting-works",
    neighborhood: "avondale",
    at: [41.9462, -87.7284],
    street: "3401 N Kedzie Ave",
    postalCode: "60618",
    website: "https://kedzie-roasting.example",
    email: "hello@kedzie-roasting.example",
    prices: [1900, 2600],
    sellsOnline: true,
    checkedOn: "2027-03-28",
  },
  {
    name: "Halsted Street Coffee",
    slug: "halsted-street-coffee",
    neighborhood: "lincoln-park",
    at: [41.9219, -87.6488],
    street: "2200 N Halsted St",
    postalCode: "60614",
    website: "https://halsted-street.example",
    phone: "(773) 555-0118",
    email: "hello@halsted-street.example",
    prices: [1800, 2400],
    sellsOnline: true,
    freeShippingFrom: 5000,
    checkedOn: "2027-04-02",
    hours: [...open([1, 2, 3, 4, 5], "07:00", "16:00"), ...open([6, 0], "08:00", "15:00")],
  },
  {
    name: "Wolf Point Roasters",
    slug: "wolf-point-roasters",
    neighborhood: "river-north",
    at: [41.8897, -87.6382],
    street: "340 N Orleans St",
    postalCode: "60654",
    website: "https://wolf-point.example",
    prices: [2000, 2500],
    sellsOnline: true,
    checkedOn: "2027-03-30",
  },
  {
    name: "Prairie Path Coffee",
    slug: "prairie-path-coffee",
    neighborhood: "oak-park",
    at: [41.8882, -87.7889],
    street: "128 N Oak Park Ave",
    postalCode: "60302",
    prices: [1600, 2100],
    sellsOnline: true,
    checkedOn: "2027-04-02",
  },
];

/** The city of the designs: three shops that take orders, and others that do not yet. */
export const SAMPLE_CITY = { shops: [BLUE_DOOR, NORTH_BRANCH, CEDAR], listings: LISTINGS } as const;
