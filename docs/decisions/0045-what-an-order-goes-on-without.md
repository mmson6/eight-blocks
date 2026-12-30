# 0045 What an order goes on without

December 2026.

**Why.** “We cannot make your Rwanda”, and Owen takes the money for it. His two Guji still come. But the Rwanda stayed in every list: “3 bags” on the shelf, at the counter and in the list of what was handed over, so somebody looked for a third bag. His own page and the emails named it, too, the shelf at home counted its cups, and we would have asked him how he liked it. The shop read that it receives money for three bags, and its numbers counted three.

**What.** `order_item.quantity` is what is in the order now. When the money for some bags goes back and the order goes on, these bags leave the line, and `left_out_bags` keeps how many they were (`tx.orders.leaveOut`, migration 0075). A line can be empty then, and no list reads empty lines.

- **`OrderRecord.items`** has only what somebody makes, looks for, hands over or drinks. **`OrderRecord.without`** has the rest. Every page of an order says it in one line: “Rwanda Nyamasheke is not in it any more. The money went back.”
- **It happens in one place**, `giveMoneyBack`: for a part of an order, when the sale is undone, and while the shop still has the order. Money for a bag that somebody had in their hands stays `money_back_bags`, and a present from us (“goodwill”) takes no bag out of an order.
- **A bag of a stopped roast stays in the lists**, also after its money went back. It stands on the shelf beside the good one, and whoever hands over the good one has to read that the other one must not leave. Once they have come for the good one, or nobody came in time, the order goes on without the stopped bag (`withoutTheStopped`): it never left the shop, so nobody asks how it was, and nobody has sold it. If nobody should drink that roast after all, they hear it like everybody else: somebody may have given them both bags. With a new bag in place of the money the stopped one stays in the order, because it was paid, and it does not stand on their shelf at home (`STAYED_IN_THE_SHOP`).
- **What was paid stays what was paid:** the receipt, the statement of the shop and the papers for a bank count the bags as they were bought.
- **The numbers of a shop**: on the day of the handover only what was in the order is sold, and money that went back before that day is not taken off a second time. By the day of the payment (the sales tax sheet) both stand there, each on its day.
- **The shop reads what it really receives.** “Went back to the customer” is a line of its own, less our commission and the card fee, which the shop gets back.

**We also looked at**

- *A count of open bags that each list works out by itself* (bought, less money back, less new bags). That was the rule until now, and the lists did not ask it.
- *A row of its own for each bag.* Prices, grinds and refunds belong to a line, and most lines are one bag.

**What follows.** Whoever reads `order_item` for a list or a count needs no rule for money: the quantity is right. Only what tells what was once paid adds `left_out_bags`. `apps/stage/test/left-out.test.ts` walks through it.
