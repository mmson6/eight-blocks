/** "3 open. Goal: first answer in 4 working hours" */
export const openLetters = (open: number): string =>
  `${open === 0 ? "None open" : `${open} open`}. Goal: first answer in 4 working hours`;
