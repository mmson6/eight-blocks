/** Where an address is on the map. */
export interface Geocoder {
  /** null: nobody knows it, or the service does not answer. The page works without a point on the map. */
  find(address: string): Promise<{ readonly lat: number; readonly lng: number } | null>;
}
