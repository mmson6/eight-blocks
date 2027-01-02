import { useEffect, useState } from "react";
import { Keyboard } from "react-native";

/** Whether the keyboard of an iPhone or an iPad is there, or on its way. Android says it only once it is there. */
export function useKeyboardIsUp(): boolean {
  const [isUp, setUp] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const both = [
      Keyboard.addListener("keyboardWillShow", () => setUp(true)),
      Keyboard.addListener("keyboardWillHide", () => setUp(false)),
    ];
    return () => {
      for (const one of both) one.remove();
    };
  }, []);
  return isUp;
}
