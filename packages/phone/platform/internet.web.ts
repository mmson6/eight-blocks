/** A browser under test says it itself. */
export const internetWorks = async (): Promise<boolean> => navigator.onLine;
