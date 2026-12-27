# 0027 The name is a word in the code, and a command changes it

December 2026. Accepted.

**What.** The name of the product stands as a plain word in every sentence that needs it. `name.json` says what it is today, and `pnpm rename` writes another one everywhere: pages, emails, the agreement, the documents, the code, the tables, the names of files (`DEPLOY.md`, “Another name”).

**Why.** When all of this was built the name was open again, because a trademark stood close to it. So a change had to be cheap, whenever the answer comes.

**What else we looked at.**

- *One constant, used in every sentence.* About 150 sentences on pages and in emails would read worse for good, for something that happens once. The documents, the tests, the addresses and the tables would still have the old name. And a sentence is more than its words: “a” becomes “an”.
- *Only what people see.* Then everybody who joins later asks what the old word in the code means.

**What follows.**

- It works until the first migration has run somewhere that counts. After that the tables keep their words, and a change is a migration.
- It was tried on a copy with a name of two words, and every test ran there: rules, database, pages on a computer and on a phone. That is also how we know that a longer name breaks no page.
- A program does not draw a logo. The files of it are few, and on the website they stand in one place.
