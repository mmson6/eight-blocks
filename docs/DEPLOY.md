# How it gets onto the servers

Status: December 26, 2026. **Nothing here has run on a real server yet, because there are no accounts.** What could be tried without them was tried in an empty folder: every step of the `Dockerfile` by hand, all migrations as an owner who is no superuser, both servers with the restricted login, a signed message of Stripe and a file of 20 MB through the website. Part 7 says what is left to try. Prices and rules of other companies were read on December 26, 2026.

Whoever does this needs an hour for the accounts, two for staging, and one more for the real site.

## 1. What stands where

```
              the internet
                   │  https://eightblocks.market
                   ▼
   Fly.io, iad  ┌─────────┐   private network   ┌─────────┐      ┌──────────┐
   (Virginia)   │ website │ ──────────────────▶ │   API   │      │  worker  │
                └─────────┘   /v1, /files       └────┬────┘      └────┬─────┘
                                                     │                │
   Neon, aws-us-east-1 (Virginia)                    ▼                ▼
                                                ┌─────────────────────────┐
                                                │       PostgreSQL        │
                                                └─────────────────────────┘
   Cloudflare R2: photos (public) and papers (private)
   Stripe, EasyPost, Resend, Shopify, Square: the API and the worker ask them,
   and what they have to say comes to https://eightblocks.market/v1/shop/webhooks/…
```

- **The website is the only thing on the internet.** The API has no public address. Why, and why not Vercel: `decisions/0023`.
- **API and worker are one image** with two commands. Two workers may run at once, and nothing is done twice.
- **Staging is the same once more**, with its own database, its own files and the test modes of every company.

| What | A month | Why that size |
| --- | --- | --- |
| Three small machines at [Fly.io](https://docs.fly.io/about/pricing) (website, API, worker), $3.69 each | $11 | One of each is always on. A second website and API start by themselves when many people come |
| [Neon](https://neon.com/pricing), plan Launch: the smallest computer all month (0.25 × 730 hours × $0.106), and storage | $20 | The worker asks every two seconds, so the database never sleeps |
| [Resend](https://resend.com/pricing) | $0, then $20 | 100 emails a day are free. One order sends about four, so from 25 orders a day on it is $20 for 50,000 a month |
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | $0 | 10 GB are free, about 20,000 photos |
| [EasyPost](https://www.easypost.com/pricing/) | $0 | Free with their own carriers, USPS is one. The postage is paid by order |
| A monitor outside, [UptimeRobot](https://uptimerobot.com/pricing/) | $0 | Looks every 5 minutes, also for a business. Every minute costs $13 |
| Alarms on your phone, [ntfy](https://ntfy.sh/) | $6 | With a name that nobody else can use |
| Staging | $4 to $11 | Its database can stay on Neon's free plan: 100 hours of a whole computer a month, 400 of the smallest. That is 16 days without a break, so its worker stops while nobody tests (`fly scale count worker=0 --app eightblocks-api-staging`) |
| The ground of the map, [Stadia Maps](https://stadiamaps.com/pricing/) | $0, then $20 | Its free plan is not for businesses. Until the opening the map can show a quiet pattern |
| **Together** | **about $40, at the opening $60, later $80** | Without Stripe's fees, which come out of each payment |

## 2. Accounts and keys

`NEEDS_MIKE.md` lists every account, who may open it, and what to click. Nobody else can do that, and no key ever belongs in a chat, a commit or a file of this repository.

`.env.example` names every setting. This is where each one goes:

| Goes to | Settings |
| --- | --- |
| The API app (API and worker) | Everything in the first part of `.env.example`, except `MIGRATION_DATABASE_URL`, `HOST`, `PORT` and `NODE_ENV` |
| The website app | `API_URL`, `WEB_URL`, `WEB_KEY` (the same as at the API), and `PUBLIC_SITE=yes` only on the real site after the opening. Once the apps are in the stores: `APPLE_TEAM_ID`, `ANDROID_APP_KEYS` and `ANDROID_ROASTER_APP_KEYS` (`MOBILE.md`, part 6), the same as at the API |
| GitHub, secrets of the repository | `FLY_API_TOKEN`, `MIGRATION_DATABASE_URL_STAGING`, `MIGRATION_DATABASE_URL_PRODUCTION` |
| GitHub, variables of the repository | `NEXT_PUBLIC_MAP_TILES_URL`, `NEXT_PUBLIC_MAP_CREDIT`, and `RELEASES=on` once part 3 is done |

**One token for the releases.** A deploy token of Fly.io opens one app, and a release changes two. So Eight Blocks gets an organization of its own there, and `fly tokens create org` makes a token that reaches nothing else.

**The ground of the map** is baked into the website when it is built, so its two settings stand at GitHub and not at Fly.io. Whoever releases from their own computer sets them there. Without them the pins stand on a plain ground.

**The login that owns the tables stands on no server.** Only the release has it. If somebody breaks into the API, they get a login that cannot change a table, and that sees a person's rows only when it says for whom.

### Another name

The name is decided. Should it ever have to change, it is one command and a few things by hand, and it belongs before everything in part 3: a migration that has run stays as it is, and people would have the old address in their emails.

```bash
pnpm rename "Long Pier" longpier.market LP    # the name, its web address, two letters for the numbers of orders
```

It writes the name on pages, in emails, in the agreement, in the documents, in the code, in the tables and in the names of files, within ten seconds. `git diff` shows it, and `git restore . && git clean -fd` takes it back. Then:

1. **The logo**, in the same files as today: `assets/brand`, the two and the app icon in `apps/web/public`, and `apps/web/app/icon.svg`. If the new one is wider or narrower, `apps/web/src/frames/logo.tsx` has its shape, and `packages/emails/src/render.ts` its width in an email. `DESIGN.md`, “Logo”, describes it.
2. **The agreement as a PDF**: `node scripts/legal-pdf.mjs docs/legal/roastery-agreement.md assets/legal/agreements/2026-12-01.pdf`
3. **The database on your own computer**, because its logins have other names now: `docker compose down --volumes && docker compose up -d`
4. **Everything once more**: `pnpm lint && pnpm typecheck && pnpm test && pnpm openapi && pnpm e2e`

What is outside of this folder has to be told by hand: the repository at GitHub, the designs, and the documents of the project.

## 3. Setting it up, once for staging and once for the real site

The commands say `staging`. For the real site take the names without it (`release.json` has both). If a name is taken at Fly.io, change it in `release.json` and in the `app` line of the two `.toml` files.

### 3.1 The database

1. A project at [Neon](https://neon.com/docs/cli/projects), one for staging and one for the real site. The region has to be the one beside the servers and cannot be changed later. PostgreSQL 16 is the version of every test here:

   ```bash
   neon projects create --name eightblocks-staging --region-id aws-us-east-1 --pg-version 16 --database eightblocks
   ```

2. For the real one, on the plan Launch: **Settings › Postgres › History window** from 1 day to **7 days** ([how](https://neon.com/docs/postgres/backup-restore/history-window)). The privacy policy says 7. And switch “scale to zero” off.
3. Take the address of the owner, the direct one without `-pooler`, and run the migrations:

   ```bash
   MIGRATION_DATABASE_URL='postgres://eightblocks_owner:…@ep-….us-east-1.aws.neon.tech/eightblocks?sslmode=verify-full' pnpm db:migrate
   ```

4. Make the login of the API. Neon wants a long password, `openssl rand -hex 32` makes one. As the owner, in `psql`:

   ```sql
   create role eb_api login noinherit password '…';
   grant eb_app, eb_system, eb_numbers to eb_api with inherit false, set true;
   grant eb_auth to eb_api with inherit true;
   ```

   `DATABASE_URL` is the same address with `eb_api` and this password. Not the one with `-pooler`: our programs keep their own connections and tell each how long a question may take, which a pooler does not pass on. A test runs exactly these lines (`packages/adapters/test/host.test.ts`).

### 3.2 The files

1. At Cloudflare R2: two buckets, `eightblocks-public` and `eightblocks-private` (for staging with `-staging`, and set `R2_PUBLIC_BUCKET` and `R2_PRIVATE_BUCKET`).
2. The public one gets a custom domain, `files.eightblocks.market`. That is `FILES_URL`. The private one gets none.
3. An API token that may read and write objects in these two buckets and nothing else.

### 3.3 The two apps

```bash
fly apps create eightblocks-api-staging
fly apps create eightblocks-staging
# The private address under which the website finds the API
fly ips allocate-v6 --private --app eightblocks-api-staging
```

Write the settings of the API into a file **outside the repository**, one `NAME=value` on each line, and hand them over. Then the same for the website:

```bash
fly secrets import --stage --app eightblocks-api-staging < ~/eightblocks-staging-api.env
fly secrets set    --stage --app eightblocks-staging \
  API_URL=http://eightblocks-api-staging.flycast \
  WEB_URL=https://staging.eightblocks.market \
  WEB_KEY='the same as at the API'
```

Three that are easy to forget: `NODE_ENV=production` (the image sets it), `CLIENT_ADDRESS_HEADER=fly-client-ip` is for the website and stands in `fly.web.toml` already, and `FILES_URL` without a slash at the end.

A server that lacks a setting does not start, and its log names the setting. That is on purpose: a site without a working card payment is worse than none.

### 3.4 The first release

```bash
export MIGRATION_DATABASE_URL_STAGING='postgres://eightblocks_owner:…'
pnpm release staging
```

The first time its last step waits in vain, because the domain does not lead there yet. Then:

```bash
fly certs add staging.eightblocks.market --app eightblocks-staging   # says which records the domain needs
fly ips list --app eightblocks-api-staging                          # one private address and no other
```

Put the records into the domain. At Cloudflare with the **grey** cloud (“DNS only”): with the orange one every visitor would seem to come from Cloudflare, and the limits against misuse would count them as one. Add `www`, too. It leads to the main address by itself.

### 3.5 The companies call us

| Company | Address | What to switch on |
| --- | --- | --- |
| Stripe, “your account” | `/v1/shop/webhooks/stripe` | `payment_intent.succeeded`, `.payment_failed`, `.canceled`, `.processing`; `charge.dispute.created`, `.updated`, `.closed`, `.funds_withdrawn`, `.funds_reinstated`; `refund.updated`, `refund.failed` |
| Stripe, “connected accounts” | the same | `account.updated`, `payout.paid`, `payout.failed` |
| Stripe, thin events | the same | `v2.core.account…` for the accounts of the shops |
| EasyPost | `/v1/shop/webhooks/easypost` | Trackers, and boxes that USPS weighed (`shipment.invoice`), with a secret |
| Resend | `/v1/shop/webhooks/mail` | `email.received`, `email.bounced`, `email.suppressed`, `email.complained` |

Stripe gives each of its three a secret. `STRIPE_WEBHOOK_SECRET` holds all three with commas between them.

Where somebody comes back to: Google `/v1/auth/callback/google`, Apple `/v1/auth/callback/apple`, Square `/connected/square`, each with the address of the site in front.

**Payouts to our own bank: “manual”**, in the settings of our Stripe account. Otherwise Stripe sends the whole balance to our bank each day, also what belongs to the shops, and on the day of their payouts nothing is there. What is ours goes over by hand.

**Apple Pay** shows only on a domain that is [registered at Stripe](https://docs.stripe.com/payments/payment-methods/pmd-registration): the main address, and staging in the sandbox.

### 3.6 Somebody watches

1. A monitor outside asks for `https://eightblocks.market/readyz` (the website, the API and the database are well) and `https://eightblocks.market/workerz` (the worker has worked in the last 15 minutes). The worker watches everything else, and only somebody outside can watch the worker.
2. `ALARM_URL` is where an alarm goes that has to wake somebody. With [ntfy](https://docs.ntfy.sh/publish/#inline-templating) it is one address, and this one turns our message into a title, a text and a loudness. Take a name for the topic that nobody can guess, or reserve one:

   ```
   https://ntfy.sh/YOUR-TOPIC?tpl=yes&t=%7B%7B.title%7D%7D&m=%7B%7B.message%7D%7D&p=%7B%7B.priority%7D%7D
   ```

   On the phone allow this topic to break through “Do not disturb”. Then ring it once on staging: open a roastery, “Report a concern”, “Food safety”. That one rings day and night.

## 4. The first day

`apps/e2e/tests/day-one.spec.ts` walks this way in a browser.

1. The first of us, with the login of the owner. It works once, and only while nobody is there:

   ```bash
   MIGRATION_DATABASE_URL='…' pnpm first-of-us you@eightblocks.market "Your Name"
   ```

2. Open `/admin/signin`, type that address and the code from the email, and make a passkey. Keep it where your phone and your computer both find it: iCloud Keychain, Google Password Manager or an app for passwords. If it is gone one day, somebody else on the list lets you make a new one (“Staff and log”). If there is nobody else: `MIGRATION_DATABASE_URL='…' pnpm lost-passkey you@eightblocks.market`, then this step once more.
3. **Agreement** (`/admin/fees`): upload the text that the lawyer has read. No shop can open without it.
4. Look at every number once. They came with the migrations and are the ones that were drawn: fees (`/admin/fees`), the first-order discount and points (`/admin/discounts`), the rules of the city, tax rates and mail holidays (`/admin/cities`).
5. **ZIP codes and neighborhoods**, with the login of the owner. “0.8 miles away”, the page of a neighborhood and the emails to people who wait near a place all need them. [US.zip](https://download.geonames.org/export/zip/US.zip) is the list of GeoNames, free with a credit, which stands in our terms. Somebody who knows the city reads `data/places_chicagoland.csv` once before:

   ```bash
   MIGRATION_DATABASE_URL='…' pnpm places chicago ~/Downloads/US.txt data/places_chicagoland.csv
   ```

   It can run again at any time, and only fills what has changed.
6. **The list** (`/admin/listings/import`): bring in `data/chicagoland_roasteries_2026-11-12.csv`. Each of the 123 stays a draft until one of us has compared it with their website.
7. “Say that Chicagoland opens soon”: from then on the first page collects the emails of people who want to hear.
8. “Open Chicagoland”. Everybody sees the directory, and whoever waited gets an email.
9. Once it may be found: `PUBLIC_SITE=yes`, then the sitemap at [Google](https://search.google.com/search-console) and [Bing](https://www.bing.com/webmasters).

## 5. A release, and back

**What is green on `main` goes to staging by itself** (`.github/workflows/release.yml`, once `RELEASES` is `on`). The real site changes only when somebody presses “Run workflow” there and picks `production`, or runs `pnpm release production`.

`db/migrations/0001_the_database.sql` is changed in place until the first server has run it. After that it stays as it is, and every change is a new file.

The order is always the same: the database, the API with the worker, the website, and then a look whether all of it answers. It works because a migration only adds. The old API goes on with the new tables, and the old website with the new API (`PRINCIPLES.md`, part 8).

**Back** takes a minute. The database stays as it is, the code goes back:

```bash
fly releases --app eightblocks-api --image          # find the one before
fly deploy   --app eightblocks-api --config fly.api.toml --image registry.fly.io/eightblocks-api:deployment-…
fly releases --app eightblocks --image
fly deploy   --app eightblocks     --config fly.web.toml --image registry.fly.io/eightblocks:deployment-…
```

**A new key** for one of the companies: `fly secrets set NAME=value --app eightblocks-api`. The machines start again one after the other. `STRIPE_WEBHOOK_SECRET` and `RESEND_WEBHOOK_SECRET` may hold the old and the new one for a while. A new `AUTH_SECRET` signs everybody out and ends every link in our emails, so change it only if somebody has seen it.

## 6. When something is wrong

| What you see | Where to look |
| --- | --- |
| “Eight Blocks is not working right now” on every page | `/readyz`. If it says `down`: Neon. If it does not answer: `fly logs --app eightblocks-api` |
| “This did not load” on one page, or an alarm that something of ours broke | `/admin/mistakes`: which page, what the program said, and the word to look for in the log. If a release went out just before, take it back first (part 5) |
| Somebody did not get an email | `/admin`, the customer, “Emails”. Or the word of their request (`x-request-id`): it stands in the log of the API, in `outbox.trace` and in `message_sent.trace` |
| Payouts stand still | `/admin/money`. Our books and Stripe differed in the night, and the page says where |
| An alarm that a job is silent | `fly logs --app eightblocks-api`, the lines of the worker: the name of the job stands beside the error. The table `job` has its last run and how often it failed |
| Too many people | `fly scale count 3 --app eightblocks`, `fly scale vm shared-cpu-2x --app eightblocks-api`. Then the database: a larger computer at Neon |
| New orders have to stop now | `/admin/switches`, “Take new orders”. Pickups go on |

Logs hold no names (`ARCHITECTURE.md`, “Logs”). Fly.io [keeps them for 7 days](https://docs.fly.io/monitoring/search-logs) and searches them: open the app there, “Search logs in Grafana”, and type the word of a request. That is free while they call it a beta. `fly logs` shows only the last ones. Our policy says 30 days at most, so whoever sends them on to a log service sets that number there, and the service has to stand in the policy.

## 7. What has to be tried on staging, before the first real order

- [ ] The two images are built, and `pnpm release staging` runs to its end
- [ ] A purchase with a test card, one that the bank asks about, one that is refused, Apple Pay on a real iPhone, and a refund. The list of everything about Stripe that no document answers stands in `NEEDS_MIKE.md`
- [ ] A shop connects a test bank, and a payout arrives. The statement and Stripe say the same to the cent
- [ ] A label in EasyPost's test mode, and its tracking
- [ ] An email arrives at Gmail, Outlook and iCloud, and not in the spam folder. [mail-tester.com](https://www.mail-tester.com/) gives it 9 of 10 or more
- [ ] An invoice sent to `blue-door@` the costs domain waits on the costs page
- [ ] **Load.** All of these people come from your one computer, and the limits against misuse would stop them. So first `fly secrets set CALL_LIMITS=off --app eightblocks-api-staging`, and `CALL_LIMITS=on` when it is over. Then `pnpm load https://staging.eightblocks.market 50 60`: 50 people for a minute, each a page a second. 95 of 100 pages in under 800 ms, and no error. On a computer with two small cores, with the database and the visitors on it too, it was 616 ms with 60 people
- [ ] **Restore.** Part 8, once, with a clock beside it
- [ ] An alarm wakes the phone at night, and the monitor writes when the worker is stopped
- [ ] A release while somebody clicks around: nobody sees an error

## 8. Can we restore?

Neon keeps every change for up to [7 days](https://neon.com/pricing) on the plan Launch, once somebody has set it (part 3.1). The privacy policy says the same number, so change both or none. Files at R2 are not in it: the public photos can be uploaded again, and papers are deleted by our own job only.

**First look, then act.** Make a branch from a moment before the mistake. It costs nothing, and the live one goes on:

```bash
neon branches create --name look --parent 2027-08-01T13:55:00Z    # the time in UTC
MIGRATION_DATABASE_URL="$(neon connection-string look)" pnpm ten-sums
MIGRATION_DATABASE_URL='the live one'                   pnpm ten-sums
```

[This](https://neon.com/docs/reference/cli-branches) makes a second database as it was then. `pnpm ten-sums` prints ten numbers of a database: people, orders, money, points, emails. The books have to add up to zero in both, and the live one can only have more.

- **A few rows are wrong:** copy them from the branch. Our books are never changed, a mistake is corrected by a new entry.
- **Everything is wrong:** stop new orders, then [restore](https://neon.com/docs/introduction/branch-restore) the live branch to that moment. Neon keeps what was there as a branch of its own. Payments that came in since then are at Stripe and not in our books: the nightly comparison finds each of them.

On the first Monday of each quarter somebody does the first half of this and writes down how long it took (`JOBS_AND_MESSAGES.md`, part 2).
