import { answer, forAndroid } from "../../../src/server/our-app";

export const dynamic = "force-dynamic";
export const GET = (): Response =>
  answer(
    forAndroid({
      customers: process.env.ANDROID_APP_KEYS,
      roasters: process.env.ANDROID_ROASTER_APP_KEYS,
    }),
  );
