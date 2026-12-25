# 0016 Whose call it is

December 2026. Accepted.

**What.** Limits count by address on the network. The website passes on the calls of its visitors and names their address, and the API believes it because the website knows a key (`WEB_KEY`). Of anybody else the API takes the address the host has seen (`CLIENT_ADDRESS_HEADER`), never what the caller writes. What is counted is a fingerprint of the address that is another one every day.

**Why.** Everybody can write `X-Forwarded-For`. A limit that believes it is none. And all visitors come through the computers of one host, so without the name everybody would share one limit.

**We also looked at** a firewall in front (it can come later and does not know what a claim code is) and at a service that counts (one more company that sees every visitor).

**What follows.** Counts for an hour or a day are in the database, so two servers count together. The 300 calls a minute are in memory, for each server.
