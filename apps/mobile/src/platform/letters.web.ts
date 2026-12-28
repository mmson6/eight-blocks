import { useFonts } from "expo-font";

export function useLetters(): boolean {
  const [isThere, error] = useFonts({
    "InstrumentSans-Regular": require("../../assets/fonts/InstrumentSans-Regular.ttf"),
  });
  return isThere || error !== null;
}
