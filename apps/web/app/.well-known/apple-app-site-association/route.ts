import { answer, forApple } from "../../../src/server/our-app";

export const dynamic = "force-dynamic";
export const GET = (): Response => answer(forApple(process.env.APPLE_TEAM_ID));
