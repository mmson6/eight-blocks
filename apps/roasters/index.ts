// The first file of the app. Our server may start it while nobody looks at it, and then this is all that is loaded.
import { whenOurServerWakes } from "@eightblocks/phone/platform/server-wakes";
import "expo-router/entry";

whenOurServerWakes(async () => undefined);
