import type { Mail } from "./render";

/** 5.1. The numbers stand in the subject, so nobody has to open the mail. */
export function signInCode(code: string): Mail {
  const shown = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${shown} is your Hereabouts code`,
    blocks: [
      { title: "Your sign-in code" },
      { code: shown },
      {
        text: "It works for 10 minutes. If you did not ask for it, ignore this email. Nobody can sign in without the code.",
      },
    ],
  };
}
