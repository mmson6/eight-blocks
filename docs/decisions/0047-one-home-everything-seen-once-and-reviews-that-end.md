# 0047 Each thing has one home, everything is seen once in a browser, and a review ends

December 2026. Mike said on December 31: clean up in one go before anybody uses it, no features until the cause of the repeated mistakes is gone, and full coverage in the browser stays. It adds to `PRINCIPLES.md` (6 and 8) and replaces “a fault gets a test before it gets a fix” and every “until nothing is found anymore”.

**What.** What is true about a thing is decided by one function in `core`. The server asks it and sends only its answer, so no screen has the facts to decide for itself. What we say stands once in `packages/words`, typed by situation. In the browser everything is seen, and nothing twice. A review reports only what hurts somebody, with proof, ends after one look at the repairs, and says SOUND or NOT SOUND. The linter holds the limits for tangled functions and long files.

**Why.** In the first week agents wrote 303,000 lines of product code and 81,000 lines of tests in 306 changes. Five of these made the product smaller, by 54 lines together. The review that began on December 30 took 72 changes in 31 hours. 42 of the mistakes it lists were serious, and they did not get fewer: 7, 13, 4 and 18 in each eight hours. 26 of the 42 had one cause: a page, an email or a widget worked out for itself what is true about an order. So another round would have found as much again.

**We also looked at**

- *Writing it all anew.* The tests below the browser pass, the walls between modules hold, and 0.8% of the code is a copy of other code. What is wrong has one shape, and that can be changed without losing what works.
- *One step each week.* Every feature in between is built on the shape that has to go. Nobody uses the product yet, so nothing has to stand still for it.
- *Few browser tests.* The common advice, and our first proposal. Mike wants full coverage. It costs about 40 minutes on one small machine for the website and both apps, and it is what makes an overhaul safe, because it does not know how the code is made.
- *Rules without a check.* Instructions alone make the first version better and do not slow the decay ([SlopCodeBench](https://arxiv.org/abs/2603.24755)).
- *Counting the lines that read a status, and letting the number only go down.* It was our first proposal. A status that is not sent cannot be read.
- *Sending the facts under a seal that only the function in `core` can open.* It was the second one, and the first kind of thing showed on January 1 why it is worse. An app from March would go on deciding by the rules of March until somebody updates it. Every page would still have all the facts beside it. And in the JSON there is no seal.
- *Hooks for the agents.* Threads in a project on claude.ai do not run them.

**What came out** (January 1, 2027, on the branch `overhaul`).

| What | December 31 | After |
| --- | --- | --- |
| Places in pages, emails and notices that read the state of a thing | 822 in 224 files | 0 in the website and both apps, because the server sends the answer and not the facts. In the emails about twenty lines ask whether a letter is still due, and none works out what it says |
| Functions over 400 lines and files over 1,000, outside of tests | 10 and 6 | 0, and the linter keeps it so |
| Emails that no browser test sends | 21 of 155 | 0 |
| Browser tests that show nothing of their own | 160 of 593 | 0 |
| Numbers of a rule typed into a sentence | 187 | 0 |
| Files that make the database | 84 | 1 |
| Links between two tables without an index for every row | 125 of 324 | 0, and `schema.test.ts` keeps it so |
| Pages that take longer than a second with 100,000 orders | 3 of 57, and the emails in the morning | 0, and `pnpm size` keeps it so |

- *Two goals were sharper in the plan, and we let them go.* No function over the linter's usual limit for tangled code (15 and 25), and no file over 500 lines. Most of these 515 functions are pages and forms that show one thing or another. Cut by a number they become more pieces and not clearer ones. So the linter refuses what is more tangled than the worst one of that day (70).
- *The tests below the browser under ten minutes.* What is left of them is money, privacy and two at once, over HTTP with a real database. On GitHub they take 13 to 21 minutes, depending on the machine. Nobody waits for them, because the browser takes longer beside them.
- *The audit.* One reader followed each of fifteen journeys from the first tap to the books. They found 85 serious mistakes, most of them older than the overhaul: money, accounts, unsafe coffee, private data, taxes. All are repaired, and each repair was read by one or two others. In most rounds they found something serious in the repair itself, so that look stays.

**What follows.** The busy month stays and grows, because one test that plays a whole city found more than forty mistakes that all others had missed. In February somebody looks at what each rule has stopped, and one that has stopped nothing goes.
