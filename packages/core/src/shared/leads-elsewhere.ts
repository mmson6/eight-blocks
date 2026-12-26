const ELSEWHERE =
  /https?:\/\/|www\.|\b[\w-]+\.(com|net|org|coffee|shop|store)\b|@[\w.]{3,}|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/i;

/** Words with a web address, an email or a phone number in them. */
export const leadsElsewhere = (words: string): boolean => ELSEWHERE.test(words);
