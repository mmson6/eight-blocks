import type { Geocoder } from "@eightblocks/core";

interface Answer {
  readonly result?: {
    readonly addressMatches?: readonly {
      readonly coordinates?: { readonly x: number; readonly y: number };
    }[];
  };
}

/**
 * Where an address is, from the US Census Bureau. Free, without a key, and only for the United States
 * (https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html).
 */
export function makeCensusGeocoder(): Geocoder {
  return {
    async find(address) {
      const url = new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
      url.search = new URLSearchParams({
        address,
        benchmark: "Public_AR_Current",
        format: "json",
      }).toString();
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
        if (!response.ok) return null;
        const at = ((await response.json()) as Answer).result?.addressMatches?.[0]?.coordinates;
        return at ? { lat: at.y, lng: at.x } : null;
      } catch {
        // Without an answer the middle of the ZIP code stands on the map.
        return null;
      }
    },
  };
}
