// The first file of the app. Our server may start it while nobody looks at it, and then this is all that is loaded.
import { hearAnswers } from "@eightblocks/phone/platform/answers";
import { whenOurServerWakes } from "@eightblocks/phone/platform/server-wakes";
import { noticeAnswers } from "./src/out/notice-answers";
import "expo-router/entry";

hearAnswers(noticeAnswers);
whenOurServerWakes(async () => undefined);
