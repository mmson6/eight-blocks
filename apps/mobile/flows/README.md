# Flows for a simulator

What a browser cannot show, tapped by [Maestro](https://docs.maestro.dev) in a simulator or on an Android phone, against the pretend world of `pnpm demo`. Everything else is tested in `apps/e2e/app`.

```sh
pnpm demo                                            # in another window
pnpm --filter @eightblocks/mobile on simulator       # or: on android
maestro test apps/mobile/flows                       # on Android: -e SHOP=http://localhost:3000 is right, too
maestro test apps/mobile/flows/pictures.yaml         # the pictures for the stores, into the folder that Maestro names
```

They ran on a simulated Android phone at GitHub on December 29, 2026 (`.github/workflows/native.yml`). The words are those of the tests in the browser, and `apps/e2e/app/flows.spec.ts` plays them there with every change. Where a phone says something in another way, like a comma between the words of a button, that test knows it.

| Flow            | What it is for                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `first.yaml`    | The first opening, and three coffees that fit                                                                                        |
| `buy.yaml`      | A guest buys. The bag is a sheet of the phone, the checkout a page                                                                   |
| `pick-up.yaml`  | Signing in with a code, and the code for the counter without a signal                                                                |
| `brew.yaml`     | The timer goes on while the app is away                                                                                              |
| `pictures.yaml` | The five pictures for the store pages                                                                                                |
| `parts/`        | Pieces of the others. `pretend.js` asks the pretend world for something, as the tests in the browser do (`apps/stage/src/given*.ts`) |
