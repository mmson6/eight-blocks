---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/*.spec.ts"
  - "apps/stage/**"
  - "apps/e2e/**"
---

# Tests

## In the browser: everything, once

A full run compares five lists with what its tests have touched, and fails if something is missing (`apps/e2e/src/lists.ts`):

1. Every situation of `docs/FLOWS.md`
2. Every page of the website and every screen of both apps
3. Every email that the code can send
4. Every call of the API
5. Every test. One that touches nothing that no other one touches has to say in a line what only it shows, or it goes: `annotation: only("two windows pay at the same moment")`

- A new page or screen goes onto its list (`apps/e2e/lists`) in the same change.
- One test walks through a situation from its first page to its last. It does not begin anew for each state on the way.
- It finds things by their name and role, as a person does. It compares a whole sentence only if that is a warning about safety or an amount.
- Amounts, dates and who-may-what are proven below, not by clicking.
- Every change runs on a computer and an iPhone, and the apps that it touches. Android, Firefox and Safari on a computer run every night. Before a release all of them run.

## Below the browser: three questions

One "no", and the test is not written. If it exists, it is deleted.

1. Would it fail for something that costs somebody money, safety, data or a main job?
2. Is it the only test that would fail for it? A browser test counts.
3. Would it still pass if the code were written anew with the same behavior?

| Level | For | Not for |
| --- | --- | --- |
| `packages/core` | Every rule and every situation: one table with its amounts, days and states | How a page says it |
| `apps/stage`, over HTTP with a real database | What only a database can break: who may, all or nothing, two at once, a job that runs again | Every case of a rule once more |
| The busy month (`busy.test.ts`) | What nobody thought of. A new thing that can happen becomes something the crowd does, and what must be true stands at the end | One story |
| Checks that walk by themselves (`doors.test.ts`) | Every call as a stranger | |

Nobody tests what the compiler, a constraint in the database or a library already guarantees, that a function was called, or what needs two unlikely things at the same moment.

## Adding, changing, taking away

- A row in a table that is there comes before a new case, and a new case before a new file.
- A repaired bug brings at most one test.
- When a behavior is proven further down, the tests above it go in the same pull request, if the five lists stay full. It says which test still holds the behavior.
- Coverage and planted faults (`pnpm --filter @eightblocks/core faults`) are read, and nobody writes a test only to raise them.
- Before one is deleted, make the mistake by hand that it is there for, and see which other test fails. That a tool finds every planted fault without it is not enough: no tool plants a wrong value in a table, half of a condition or a day in winter.
- A test that fails now and then is repaired within a week or deleted.

## A change that nobody should see

Cleaning up must not change what people read. Two ways to prove it, and neither leaves anything behind:

- **Words:** keep the old function beside the new one, ask both about thousands of made-up things in every mixture, and delete the old one and the question again. It takes seconds and finds what no page shows.
- **Pages:** `pnpm said` runs the browser tests and the server tests twice, on the code before this branch and on the code now, and shows each difference in what a page, screen, email, notice or lock screen says. `pnpm said website tests/orders.spec.ts` runs only some of them. On GitHub every pull request is compared like that: the step “said” of each job.
