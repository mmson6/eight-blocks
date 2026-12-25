# Progress

Read this first at the start of each round. It says where the code stands and what comes next. `BUILD_PLAN.md` has the milestones, this file the state.

Mike's order of December 25, 2026: build everything except the mobile app, without stopping for his confirmation, check and fix again and again, and leave what only he can do for the end (`NEEDS_MIKE.md`).

## How to start

```bash
. /home/claude/env.sh              # DATABASE_URL and no telemetry; also goes to the repository
pg_ctlcluster 16 main start        # if the database is down
pnpm lint && pnpm typecheck && pnpm test
```

- pnpm 12 has to be installed for real (`npm i -g pnpm@12.30.1`). The copy that pnpm 10 downloads by itself cannot be started by turbo.
- After a new migration: `pnpm --filter @hereabouts/adapters schema` writes the table types and `docs/TABLES.md`.
- The designs: `S=/tmp/claude-0/s/594556516696/scratchpad`. `python3 $S/src.py 2.1 2.3` prints the design source of pages by number, `python3 $S/pg.py out.jpg 420 M 2.1 2.3` puts their pictures side by side (`D` for computer).

## How the code is built

| Where | What |
| --- | --- |
| `packages/core/src/<module>` | Rules, pure functions. Modules never import each other, only `shared` |
| `packages/core/src/ports` | What stands outside: payments, email, labels, secrets, `UnitOfWork` |
| `packages/core/src/use-cases` | Joins rules, ports and `Tx` (`tx.ts`: what a use case may read and write) |
| `packages/core/src/testing` | Working fakes of the ports |
| `packages/adapters/src/postgres/stores` | The SQL behind `Tx`. `asSystem` for rows that only our own code may write |
| `packages/adapters/src/postgres/menu.ts` | What shops sell now. Lists, coffee page, bag and checkout all read this |
| `packages/adapters/src/auth` | Signing in (Better Auth), own tables, own role `hb_auth` |
| `packages/contracts` | `endpoint({...})`: one description for check, types, OpenAPI, client (`call`) and the stranger test |
| `packages/backend` | Awilix container, config, worker jobs, emails. Used by `apps/api` and `apps/worker` |

## Done

- [x] Git, newest tools, walls between modules, import circles, forgotten awaits
- [x] Table types from the database, fast test databases
- [x] Migrations 0009 (sign-in, jobs), 0010 (buying)
- [x] Rules: roast days, bag, card fee, first-order discount, books, pricing of a whole bag
- [x] Buying as use cases, with fakes for payments, email, labels

## Now

- [ ] `packages/backend`, API server with doors, buying over HTTP with tests on a real database

## Next

1. UI kit from the designs, page frames, first pages, Playwright with fakes and a settable clock, the three lists
2. All customer pages, then orders and problems, the roastery, numbers, admin, later versions
3. Checks still open from `PRINCIPLES.md` part 10: coverage and mutation limits (28 gaps in pricing), breaking-change check, gallery page, `docs/decisions`

## Decisions made while building (each gets a page in `docs/decisions`)

- No pg-boss: our own `outbox` and a `job` table, so that jobs read the clock they are handed and tests can set it.
- No generated client (orval): the client is made from the same `endpoint` objects.
- One transfer to a shop for each payout (`payout.stripe_transfer_id`), not one for each order.
- Card check before paying: Stripe confirmation token, its preview has the card's fingerprint, then the server creates and confirms the payment.
- The card fee rate is a setting of the market.
