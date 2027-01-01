import type { CoffeePage, RoasterPage } from "@eightblocks/contracts";
import { weekdayLong } from "@eightblocks/words";
import { paths } from "../paths";

// What search engines read (ARCHITECTURE.md, "Being found"). Only what also stands on the page.

const base = process.env.WEB_URL ?? "http://localhost:3000";

const Json = ({ data }: { readonly data: unknown }) => (
  <script
    type="application/ld+json"
    // biome-ignore lint/security/noDangerouslySetInnerHtml: our own JSON. "<" is written so that no text can end the script
    dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
  />
);

export function ProductData({ coffee: c }: { readonly coffee: CoffeePage }) {
  if (c.state.is === "gone") return null;
  const url = `${base}${paths.coffee(c.market.slug, c.shop.slug, c.slug)}`;
  return (
    <Json
      data={{
        "@context": "https://schema.org",
        "@type": "Product",
        name: c.name,
        description: c.description ?? c.notes.join(", "),
        category: "Coffee",
        brand: { "@type": "Brand", name: c.shop.name },
        ...(c.photos.length > 0 ? { image: c.photos.map((p) => new URL(p.url, base).href) } : {}),
        offers: c.sizes.map((s) => ({
          "@type": "Offer",
          url,
          name: s.label,
          price: (s.priceCents / 100).toFixed(2),
          priceCurrency: "USD",
          availability:
            c.state.is !== "for_sale"
              ? "https://schema.org/OutOfStock"
              : s.ready
                ? "https://schema.org/InStock"
                : "https://schema.org/PreOrder",
          seller: { "@type": "Organization", name: c.shop.name },
        })),
      }}
    />
  );
}

export function RoasterData({ roaster: r }: { readonly roaster: RoasterPage }) {
  return (
    <Json
      data={{
        "@context": "https://schema.org",
        "@type": "LocalBusiness",
        name: r.name,
        url: `${base}${paths.roaster(r.market.slug, r.slug)}`,
        ...(r.street
          ? {
              address: {
                "@type": "PostalAddress",
                streetAddress: r.street,
                addressLocality: r.town,
                addressRegion: r.region,
                postalCode: r.postalCode,
              },
            }
          : {}),
        ...(r.at ? { geo: { "@type": "GeoCoordinates", latitude: r.at.lat, longitude: r.at.lng } } : {}),
        ...(r.phone ? { telephone: r.phone } : {}),
        ...(r.week.length > 0
          ? {
              openingHoursSpecification: r.week.map((h) => ({
                "@type": "OpeningHoursSpecification",
                dayOfWeek: weekdayLong(h.weekday),
                opens: hhmm(h.opens),
                closes: hhmm(h.closes),
              })),
            }
          : {}),
      }}
    />
  );
}
const hhmm = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
