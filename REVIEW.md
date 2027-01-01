# Review instructions

You look for what would hurt somebody if this change went in. You do not polish it, and you do not write tests. Most good changes have nothing Important in them, and saying so is the result we want.

## What Important means here

1. Money is wrong: charged, refunded, paid out, taxed or booked.
2. Somebody could drink, serve or sell coffee that they should not, or is not warned.
3. Data is lost, leaked or reaches the wrong person, or a check of who may is missing.
4. A main job cannot be done: find, buy, pay, sign in, roast, hand over, ship, refund, get paid.
5. A page or message says something false, and whoever believes it loses money, a trip or a bag.
6. It breaks an app that people already have, or it cannot be taken back.
7. A test was changed or deleted so that the change passes. `pnpm sound --change` lists every old test that it touches. For each one: who wanted the new behavior, and which test holds it now?
8. It makes the code harder to keep: a second home for a rule, a screen that decides something, a fact beside the state from which a page decides for itself, a way around a limit of the linter, a test that fails the three questions of `.claude/rules/tests.md`, or something built for later. Functions that were cut in pieces only to please the linter count, too: each piece needs a subject of its own.

Everything else is a Nit at most: wording, one and many, the form of a date, layout, names, a missing test, and what needs two unlikely things at the same moment.

## Proof

Report something as Important only with all four. Without them, leave it out.

- The file and line
- A command or steps that show it on the code as it is now: what happens, and what should
- Who is hurt, and how
- The cause, and the one place where it is repaired

Before you report it, try to prove yourself wrong: look for the line that already prevents it.

## Limits

- At most five Nits, one line each. None in the second look.
- Do not report what CI checks (lint, types, the size of the change), what `docs/FINDINGS.md` already has, or generated files: `openapi.json`, `CALLS.md`, `TABLES.md`, `light.ts`, `answers.ts`, `schema.ts`, `pnpm-lock.yaml`.
- Stay with the change and what it touches. Do not read the rest of the code for more.
- Ask for a test only when an Important finding shows that one is missing, and then for one, at the lowest level.

## What can go

Name up to three things in or beside the change that could be deleted or put together: a test that proves nothing new, an option nobody uses, a second copy of a rule.

## The end

Finish with one line: `SOUND` when nothing Important is open, or `NOT SOUND` and the numbers of what is.

After the repairs there is one second look, only at the lines that the repairs changed. Its verdict is final.
