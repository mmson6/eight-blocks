# The stage

The whole product on one computer, with nothing outside: the real server, the real database, the real website, and
working fakes for the payment company, the label service and the mail. The clock stands still at Thursday, April 15,
2027, 9:12 am in Chicago, the day of the designs, until somebody moves it.

- `pnpm demo` starts it with the website, to click through everything without a single account or key.
- The end-to-end tests start one for each of their workers (`apps/e2e`).

Only here exist addresses that begin with `/test/`. The real server has none of them.
