/** A name as it stands in an address: "Doña Ana & Sons" is "dona-ana-and-sons". `nothing`: for a name without a letter. */
export const slugOf = (name: string, nothing: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "") || nothing;
