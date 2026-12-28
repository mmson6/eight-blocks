import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useEffect, useMemo } from "react";

const STEP: number = require("../../assets/sounds/step.wav");
const DONE: number = require("../../assets/sounds/done.wav");

/** The two sounds of the brew timer. A phone that is on silent stays silent, and music goes on beside them. */
export function useSounds() {
  const step = useAudioPlayer(STEP);
  const done = useAudioPlayer(DONE);
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: "mixWithOthers",
      shouldPlayInBackground: false,
    }).catch(() => undefined);
  }, []);
  return useMemo(() => {
    const play = (player: typeof step) => {
      player.seekTo(0).catch(() => undefined);
      player.play();
    };
    return { step: () => play(step), done: () => play(done) };
  }, [step, done]);
}
