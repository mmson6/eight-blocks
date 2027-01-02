/** Stands in for the phone where a test only works something out. */
export const Platform = {
  OS: "ios",
  select: <T>(by: { readonly ios?: T; readonly default?: T }) => by.ios ?? by.default,
};
