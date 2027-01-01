// What the words of the apps ask of a phone. They only want to know which of the two it is.
export const Platform = { OS: "ios", select: (of: Record<string, unknown>) => of.ios ?? of.default };
export const Appearance = { getColorScheme: () => "light" };
export const StyleSheet = { create: (of: unknown) => of, hairlineWidth: 1 };
export const Dimensions = { get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) };
export const useColorScheme = () => "light";
export const useWindowDimensions = () => ({ width: 390, height: 844, scale: 3, fontScale: 1 });
