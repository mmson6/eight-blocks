# 0040 One list for several hands, and taps that have waited

December 2026. Drawn as roasters 4.1 to 4.23, 5.4, 10.1 and 10.2.

**What.** Ticks at the packing table, the order of the roast, what is weighed, what is in the roaster and what the label printer has printed last lie on our server and not on a device (`packed_bag`, `roast_order`, `batch_in_work`, `roast_without`). Every device of a shop shows the same. A device that nobody uses finds out with its next question, ten seconds later at the most.

**Each tick is a line of its own**, and not one large list that is saved as a whole. Two people who tick two bags at the same moment write two lines. Nobody takes away what somebody else did a second ago. The same tick twice changes nothing, and keeps the name of whoever was first.

**Without a signal** the device writes each tap down first and sends it later. All of them go out together (`sendTaps`), the oldest first. Each carries

- an id that the device made. The same one twice counts once, also when our answer was lost.
- how long ago it was, and never at which hour. The clock of a tablet can be wrong.

Our server answers for each of them: it counts, we had it already, it is too old, it does not fit any more, or try again. After three days we do not take an hour from a device any more, and the page asks once.

**What waits is what has happened in the shop anyway:** handed over, on the shelf, roasted, weighed, packed, counted, another bag given, green coffee that arrived. What promises something to a customer or moves money needs a signal, and the page says so. "Sold out" waits, too, and says that people can still buy it until then.

**A number that two people know** goes back together with what the page had shown. Ready bags: "there were 3, now there are 5" adds two, also if somebody has bought one in between.

**A code that nobody could check** counts, and if it was wrong the shop hears it as soon as the signal is back.

**We also looked at**

- *A library that keeps two databases the same* (CRDT, or a copy of the database on the tablet). Made for people who write one text together. Here each tap has its own rule: whether a bag may still be handed over, only our server knows.
- *The last one wins, for the whole list.* With two people at one table every fifth tick would be gone.

**What follows.** A new tap that has to work without a signal needs three things: a line in `WaitingTap`, its case in `sendTaps`, and its place in the test of chance (`apps/stage/test/busy.test.ts`).
