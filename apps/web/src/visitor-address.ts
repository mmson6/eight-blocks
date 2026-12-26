/**
 * Whose computer it is on the network, for the limits against misuse. `CLIENT_ADDRESS_HEADER` names the header in which the
 * host writes it, "fly-client-ip". It has to be one that a visitor cannot write: a list such as `x-forwarded-for` begins with
 * whatever the visitor has put there, and only a computer of ours without a host in front uses it.
 */
export const visitorAddress = (headers: Headers): string =>
  headers
    .get(process.env.CLIENT_ADDRESS_HEADER || "x-forwarded-for")
    ?.split(",")[0]
    ?.trim() ?? "";

/** In our own words from here to the API, because every proxy in between changes the usual ones. */
export const VISITOR = "x-visitor-address";
