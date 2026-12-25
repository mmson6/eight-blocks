# Hereabouts

A marketplace for local coffee roasteries, starting in Chicagoland. Read `CLAUDE.md` and `docs/` before changing anything.

This is the M0 skeleton from `docs/BUILD_PLAN.md`: the structure, one use case wired end to end, the database migration runner, and the checks that keep the structure honest. It is not a product yet.

## What is here

```
apps/
  api/        Fastify server. Composition root in src/container.ts
  worker/     Placeholder process. Does no work yet
  web/        Next.js. One placeholder page
packages/
  core/       Domain and use cases. No framework imports
  adapters/   Postgres (Kysely), migration runner, system clock
  contracts/  Zod schemas shared by api and web
  ui/         Design tokens, Button, LogoMark
  testing/    Temp-database helper; re-exports the fakes from core
db/migrations/  0001 schema · 0002 markets, indexes · 0003 row-level security · 0004 ready stock, events, pickup · 0005 orders from payment to payout · 0006 app and version 1.1 · 0007 claiming, coffees, team · 0008 problems and the owner's numbers
db/measure/     Test data and queries behind the timings in ARCHITECTURE. Never for a real database
docs/         PRODUCT, FLOWS, OWNERS, PROBLEMS, NUMBERS, JOBS_AND_MESSAGES, WORDS, API, ARCHITECTURE, PRINCIPLES, DESIGN, BUILD_PLAN
data/         Roastery research CSV (directory seed, unverified)
```

`packages/core` also holds the tested rules that have no screen yet: the steps of an order, what happens when a shop forgets one, the tax on it, what a refund is made of, what a shop is offered before it signs, who gets a page, what a coffee needs to be sold, what happens with each reported problem, and every formula of the owner's numbers.

The one use case that is wired from the web to the database is `quoteCommission`: "what commission would this order pay?". It runs through every layer:

`GET /v1/dev/commission-quote` → `makeQuoteCommission` (core) → `FeePlanReader` port → Postgres adapter → `fee_plan`, `fee_rule`, `roastery_fee_assignment`.

## Run it

Needs Node 22+, pnpm 10, and PostgreSQL 16+.

```sh
pnpm install
cp .env.example .env
docker compose up -d          # or point DATABASE_URL at any PostgreSQL 16+
# Made a database with an earlier copy of this code? Drop it first: 0004 to 0008 changed on Dec 24.
export $(grep -v '^#' .env | xargs)
pnpm db:migrate               # applies db/migrations
pnpm dev                      # api on :4000, web on :3000
```

Try it:

```sh
curl localhost:4000/healthz
curl localhost:4000/readyz
# insert a roastery first, then use its id:
psql "$DATABASE_URL" -c "insert into roastery (market_id, timezone, slug, name) select id, timezone, 'demo', 'Demo' from market where slug = 'chicago' returning id"
curl "localhost:4000/v1/dev/commission-quote?roasteryId=<id>&acquisition=platform&orderSeq=first&itemSubtotalCents=2200"
# → {"planCode":"standard","rateBps":2500,"commissionCents":550,...}
```

## Checks

| Command          | What it does                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`      | Biome (format and lint), then `scripts/check-boundaries.mjs`, which fails if `core` imports a framework or reads the clock |
| `pnpm typecheck` | `tsc --noEmit` in every package                                                                                            |
| `pnpm test`      | Vitest. Tests that need Postgres run only when `DATABASE_URL` is set, and skip otherwise                                   |
| `pnpm build`     | Builds the web app                                                                                                         |
| `pnpm openapi`   | Regenerates `apps/api/openapi.json` from the route schemas                                                                 |

## Status on 2026-12-24

Run and passing in the environment this was written in (Node 22, PostgreSQL 16). The browser check is from 2026-11-12; the rest was run again on 2026-12-24:

- `pnpm lint`, `pnpm typecheck`
- `pnpm test`: 515 tests with a database (333 run and 182 skip without one). Many of them prove the row-level security rules as the restricted login
- The eight migrations on an empty database (147 tables), and a second run that applies nothing
- `pnpm build`; the page checked in a browser at 390px and 1280px
- The API started for real and answered the three routes above
- Query plans and timings on 600,000 orders and two years of owners' numbers, with security on: see `docs/ARCHITECTURE.md`, "Performance"

Not done, and not claimed:

- **Better Auth** (email code, Google, Apple). Needs your Resend, Google, and Apple credentials. This is the next M0 item.
- **Deploys** (Vercel, Fly.io, Neon). Needs your accounts.
- **CI on GitHub.** `.github/workflows/ci.yml` is written but has never run.
- **`docker-compose.yml`** is written but was not run (no Docker where this was built).
- **The checks of `docs/PRINCIPLES.md`, part 10.** Walls between modules, limits for coverage and planted faults, a container that is complete at the start. They come before the first page.
- **Playwright journeys and axe.** None yet; the first journey belongs to M1.
- **The first 12 UI components.** Two exist: `Button` and `LogoMark`.
- **Worker.** Starts and stops cleanly, runs no jobs. pg-boss and the outbox arrive in M1.
- **Generated API client** (orval). The OpenAPI document is generated; the client is not.

## Database roles

Locally the superuser in `docker-compose.yml` is enough. In production the API must log in as a role with no rights of its own; see `docs/ARCHITECTURE.md`, "Security". Run migrations with `MIGRATION_DATABASE_URL` set to the owner's connection string.
