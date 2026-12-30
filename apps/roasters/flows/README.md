# Flows for a simulator

What a browser cannot show, tapped by [Maestro](https://docs.maestro.dev) on a simulated phone or tablet, against the pretend world of `pnpm demo`. It works as in the customer app (`apps/mobile/flows/README.md`), and `apps/e2e/roasters/flows.spec.ts` plays the same flows in a browser with every change.

| Flow           | What it is for                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| `counter.yaml` | Ana signs in with a code, and hands a bag over                                                        |
| `pocket.yaml`  | A bag is handed over without a signal, and the app is closed. The phone sends it by itself later      |
| `roast.yaml`   | The first batch goes in                                                                               |
| `tablet.yaml`  | A device that belongs to the shop: the owner lets it in, and it rings when somebody is at the counter |
| `pages.mjs`    | Every page that the walk photographs afterwards                                                       |
