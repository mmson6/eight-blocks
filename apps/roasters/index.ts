// The first file of the app. Our server may start it while nobody looks at it, and then this is all that is loaded.
import { hearAnswers } from "@eightblocks/phone/platform/answers";
import { whenOurServerWakes } from "@eightblocks/phone/platform/server-wakes";
import { bringOutside } from "./src/out/keep";
import { noticeAnswers } from "./src/out/notice-answers";
import { sendLeft } from "./src/taps/leaves";
import { sendWaiting } from "./src/taps/queue";
import "expo-router/entry";

hearAnswers(noticeAnswers);
whenOurServerWakes(async () => {
  // There is a signal, so what was tapped without one goes out as well, also from a pocket.
  await Promise.allSettled([sendWaiting(), sendLeft()]);
  await bringOutside(0);
});
