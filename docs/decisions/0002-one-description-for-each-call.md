# 0002 One description for each call

December 2026. Accepted.

**What.** `endpoint({...})` in `packages/contracts` describes a call once: address, who may come in (`door`), what arrives, what goes back, whether it happens once, how often it may be asked. From this one object come the check on the server, the types on both sides, the OpenAPI document, the client (`call`), and the test that sends a stranger to every door.

**Why.** A generated client is a second copy that can be old. Here a change that breaks a page does not compile. A door that nobody named does not compile either.

**We also looked at** orval on the OpenAPI document (the plan until December) and tRPC (no document for the mobile app, and no plain HTTP to test against).

**What follows.** The mobile app, when it comes, uses the same package. The OpenAPI document is written out for everybody else. The website never imports Zod: it takes types.
