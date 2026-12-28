import { answer, forAndroid } from "../../../src/server/our-app";

export const dynamic = "force-dynamic";
export const GET = (): Response => answer(forAndroid(process.env.ANDROID_APP_KEYS));
