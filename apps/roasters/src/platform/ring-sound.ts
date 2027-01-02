import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";

const SOUNDS = {
  /** Somebody is at the counter. */
  here: require("../../assets/sounds/here.wav") as number,
  /** A ready bag was sold and waits to be set aside. */
  sold: require("../../assets/sounds/sold.wav") as number,
};
export type RingSound = keyof typeof SOUNDS;

const players: Partial<Record<RingSound, AudioPlayer>> = {};
let isLoud = false;
/** It rings also when the iPad is muted, and music from the same one goes quieter for it: somebody stands there and waits. */
export function ring(which: RingSound): void {
  if (!isLoud) {
    isLoud = true;
    setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "duckOthers",
      shouldPlayInBackground: false,
    }).catch(() => {
      isLoud = false;
    });
  }
  players[which] ??= createAudioPlayer(SOUNDS[which]);
  const player = players[which];
  player.seekTo(0).catch(() => undefined);
  player.play();
}
