# 0047 Each thing has one home, everything is seen once in a browser, and a review ends

December 2026. Mike said on December 31: clean up in one go before anybody uses it, no features until the cause of the repeated mistakes is gone, and full coverage in the browser stays. It adds to `PRINCIPLES.md` (6 and 8) and replaces “a fault gets a test before it gets a fix” and every “until nothing is found anymore”.

**What.** What is true about a thing is decided by one function in `core`. The state is sealed in what the API sends, so no screen can decide for itself, and the compiler says so. What we say stands once in `packages/words`, typed by situation. In the browser everything is seen, and nothing twice. A review reports only what hurts somebody, with proof, ends after one look at the repairs, and says SOUND or NOT SOUND. The linter holds the limits for tangled functions and long files.

**Why.** In the first week agents wrote 303,000 lines of product code and 81,000 lines of tests in 306 changes. Five of these made the product smaller, by 54 lines together. The review that began on December 30 took 72 changes in 31 hours. 42 of the mistakes it lists were serious, and they did not get fewer: 7, 13, 4 and 18 in each eight hours. 26 of the 42 had one cause: a page, an email or a widget worked out for itself what is true about an order. So another round would have found as much again.

**We also looked at**

- *Writing it all anew.* The tests below the browser pass, the walls between modules hold, and 0.8% of the code is a copy of other code. What is wrong has one shape, and that can be changed without losing what works.
- *One step each week.* Every feature in between is built on the shape that has to go. Nobody uses the product yet, so nothing has to stand still for it.
- *Few browser tests.* The common advice, and our first proposal. Mike wants full coverage. It costs about 40 minutes on one small machine for the website and both apps, and it is what makes an overhaul safe, because it does not know how the code is made.
- *Rules without a check.* Instructions alone make the first version better and do not slow the decay ([SlopCodeBench](https://arxiv.org/abs/2603.24755)).
- *Counting the lines that read a status, and letting the number only go down.* It was our first proposal. Sealing the state does the same without a script, and for good.
- *Hooks for the agents.* Threads in a project on claude.ai do not run them.

**What follows.** `OVERHAUL.md` says how the old code gets there, and goes when it is done. The busy month stays and grows, because one test that plays a whole city found more than forty mistakes that all others had missed. In February somebody looks at what each rule has stopped, and one that has stopped nothing goes.
