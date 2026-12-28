# Flows for a simulator

What a browser cannot show, tapped by [Maestro](https://docs.maestro.dev) in a simulator or on an Android phone, against the pretend world of `pnpm demo`. Everything else is tested in `apps/e2e/app`.

```sh
pnpm demo                                            # in another window
pnpm --filter @eightblocks/mobile on simulator       # or: on android
maestro test apps/mobile/flows                       # on Android: -e SHOP=http://localhost:3000 is right, too
maestro test apps/mobile/flows/pictures.yaml         # the pictures for the stores, into the folder that Maestro names
```

**They were written on December 28, 2026, on a computer without a simulator, and have never run.** The words are those of the tests in the browser. Whoever runs them for the first time will have to put some taps right, most likely where a phone shows its own page: the keyboard, a menu, a sheet.

| Flow            | What it is for                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `first.yaml`    | The first opening, and three coffees that fit                                                                                        |
| `buy.yaml`      | A guest buys. The bag is a sheet of the phone, the checkout a page                                                                   |
| `pick-up.yaml`  | Signing in with a code, and the code for the counter without a signal                                                                |
| `brew.yaml`     | The timer goes on while the app is away                                                                                              |
| `pictures.yaml` | The five pictures for the store pages                                                                                                |
| `parts/`        | Pieces of the others. `pretend.js` asks the pretend world for something, as the tests in the browser do (`apps/stage/src/given*.ts`) |
