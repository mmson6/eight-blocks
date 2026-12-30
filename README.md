# Eight Blocks

A marketplace for local coffee roasteries, starting in Chicagoland. Customers buy from several roasters in one bag and pick up or have it shipped. Roasters run their day, their page and their numbers here. We run the directory and stand in between when something goes wrong.

It is built: the website, the API, the worker, every page for customers, roasteries, businesses and ourselves, and two apps: one for whoever drinks the coffee, and one for whoever roasts it, also on the tablet at their counter. What stands between this and a first customer needs accounts and signatures, and is listed in [`docs/NEEDS_MIKE.md`](docs/NEEDS_MIKE.md).

Read [`CLAUDE.md`](CLAUDE.md) before changing anything. It names the documents and the rules.

## Look at it

Needs Node 26, pnpm 12 and PostgreSQL 16.

```sh
npm i -g pnpm@12.30.1
pnpm install
docker compose up -d                                   # or any PostgreSQL 16
export DATABASE_URL=postgres://eightblocks:eightblocks@localhost:5432/eightblocks
pnpm demo                                              # http://localhost:3000
```

`pnpm demo:app` makes the app for customers first, in a version for a browser, and shows it as an iPhone and as an Android phone beside each other. `pnpm demo:roasters` does it with the app for roasteries, on tablets, too. How they get onto a real phone or tablet: [`docs/MOBILE.md`](docs/MOBILE.md).

`pnpm demo` needs no account anywhere. It is the whole product with small stand-ins for Stripe, the mail, the labels and the banks, three sample roasteries, and a clock that stands on Thursday, April 15, 2027. The first lines it prints say how to sign in as a customer, as an owner and as one of us.

## Work on it

```sh
cp .env.example .env                                   # what is empty has a stand-in in development
export $(grep -v '^#' .env | xargs)
pnpm db:migrate
pnpm dev                                               # api :4000, web :3000, worker
```

| Command                                      | What it does                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                  | Style, the walls between modules, dead links, code nobody uses, and sentences with a number of a rule         |
| `pnpm typecheck`                             | Types in every package                                                                                        |
| `pnpm test`                                  | Rules, use cases over HTTP, the database. What needs a database is skipped without `DATABASE_URL`             |
| `pnpm e2e`                                   | Builds the website and goes through every situation in a browser: `--project=computer`, `android` or `iphone` |
| `pnpm --filter @eightblocks/e2e app`         | The same for the app, in a version for a browser that `pnpm --filter @eightblocks/mobile browser` makes       |
| `pnpm --filter @eightblocks/e2e roasters`    | The same for the app for roasteries (`@eightblocks/roasters browser`), as a phone and as a tablet             |
| `pnpm --filter @eightblocks/mobile phone`    | The code of the app that only a real phone runs: every page opens, every button is pressed                    |
| `pnpm openapi`                               | Writes `apps/api/openapi.json` and `docs/CALLS.md` from `packages/contracts`. CI fails if they are old        |
| `pnpm --filter @eightblocks/adapters schema` | After a new migration: the table types and `docs/TABLES.md`                                                   |
| `pnpm --filter @eightblocks/core coverage`   | How much of the rules the tests reach, with a limit                                                           |
| `pnpm --filter @eightblocks/core faults`     | Plants faults in the code for money and counts how many a test notices                                        |

On a real installation ([`docs/DEPLOY.md`](docs/DEPLOY.md)): `pnpm release staging` puts a commit online, `pnpm first-of-us` lets the first of us in, `pnpm places` loads ZIP codes and neighborhoods, `pnpm load` sends visitors who only look, and `pnpm ten-sums` compares two databases.

## Where things are

```
apps/      api, worker, web, mobile (the app for customers), roasters (the app for roasteries), stage (the API with fakes, and its tests), e2e (Playwright)
packages/  core, adapters, backend, contracts, emails, words, ui, phone (what both apps need), testing
db/        migrations, and data for measuring how fast it is
docs/      what it does, by which rules, and why
assets/    pictures and papers of the samples
data/      the list of roasteries that the directory begins with, not compared with their websites yet
```

How the parts fit together: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). How to put it on the internet: [`docs/DEPLOY.md`](docs/DEPLOY.md).
