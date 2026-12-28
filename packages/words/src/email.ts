/**
 * An email that can be right: the same rule as in the checks of our server (Zod), held together by a test in the app. So nobody hears "That
 * did not work" about an address that the page has let through, and no half of one ("dana@example.c") is asked about while somebody types.
 */
export const isEmail = (text: string): boolean => {
  const email = text.trim();
  return (
    email.length <= 200 &&
    /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/.test(
      email,
    )
  );
};
