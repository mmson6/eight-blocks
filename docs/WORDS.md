# Words for the cases nobody drew

Written 2026-12-24. Some pages can say several things, and the designs show one of them. Here are the others, in the same voice: what happened, what it means for you, one button. They all fit in the place where the drawn sentence stands. The product owner may change every word.

Other lists of this kind stand where they belong: the reasons of a shop and the choices of a customer in `FLOWS.md`, the 23 reports and the tip before a refund in `PROBLEMS.md`, the titles of the numbers pages in `NUMBERS.md`, what each email says in another case in `JOBS_AND_MESSAGES.md`.

## 1. Is this address right? (2.3, 2.10, App 4.14, 4.15, 4.27)

| USPS says | The page says | Buttons |
| --- | --- | --- |
| It is complete | Nothing. The label takes the spelling of USPS, the page keeps the customer's | |
| The apartment is missing | “Is the apartment missing? USPS knows this address, but it has several apartments. Without the number the box may come back.” | Add the apartment. It is a house, use it |
| The street exists, the number does not | “USPS does not know this number. Please look at the street and the number once more.” | Change it. It is right, use it |
| The street and the ZIP do not fit | “Is this your address? Did you mean 2718 W Palmer St, Chicago, IL 60647?” | Yes. No, keep mine |
| It knows nothing like it | “USPS does not know this address. A box sent there may come back, and sending it again costs the postage.” | Change it. It is right, use it |
| Another state | “We do not ship to Indiana yet. Our roasters ship within Illinois. You can still pick up at any of them.” | Change address. Pick up instead |
| A PO box | Nothing. USPS delivers there | |
| Nothing, because the service is down | Nothing. The address is checked again before the label is bought (`FLOWS.md`, part 6) | |

A customer can always overrule the check. If the box then comes back, the new postage is theirs, and the page has said so.

## 2. The total changed (2.5, App 4.19)

Only a higher total stops the payment and asks. A lower one is simply shown.

| Why | The page says |
| --- | --- |
| The card, the address or the account had the $3.00 before | “This card has ordered from Blue Door Roasters before, so the $3.00 first-order discount does not apply.” Or, when we knew it before the card was there, “This email or address” |
| The shop changed a price while the page was open | “The price of Ethiopia Guji Hambela changed from $22.00 to $23.00.” |
| The tax is another one at this address. Only once we file it ourselves: until then the shop's town counts, and an address changes nothing | “Sales tax is $1.53, not $0.92.” |
| The points were used somewhere else | “Your 184 points were used in another order a moment ago.” |

Postage never makes a total higher: the customer pays the lower of the two prices (`postageFor`).

## 3. Things changed while your bag waited (2.9, App 4.25)

Each thing has one line, and one button that leads on. “Keep the rest” goes on with everything that can still be bought.

| What | The line says | Button |
| --- | --- | --- |
| Sold out, and a roast makes it | “Sold out. Next roast Thu, Apr 22” | Switch to Apr 22 |
| Sold out, and no roast is planned | “Sold out. No roast is planned yet” | Tell me when. It leads to the page of the coffee, where they leave their email |
| The roast is closed or moved | “New date. Now roasts Tue, Apr 27. Orders for Apr 20 closed” | |
| Another price | “New price. Now $23.00. It was $22.00” | |
| Fewer bags are left | “Fewer left. There are only 2 left” | |
| The coffee left the menu | “Gone. Blue Door took it off the menu” | See what comes closest (`closeInTaste`, on the page of the coffee) |
| The size is gone | “Size gone. The 2 lb bag is gone. There is 12 oz for $22.00” (`otherSize`: the closest in weight that can be bought) | Take 12 oz |
| The grind is gone | “New grind. They do not grind for French press anymore. Now whole bean” | |
| The shop takes a break | “On a break. Blue Door takes orders again on Thu, Jun 3” | Tell me when |

A shop that does not ship anymore has no “Ship it” on the page of the bag, and the coffee waits there for pickup.

## 4. The payment did not go through (2.4, App 4.18, 12.7, App 7.9)

Nothing has been charged, and the bag is still there: that always comes first. Then the reason, if Stripe names one we may pass on ([list](https://docs.stripe.com/declines/codes)).

| Stripe's code | The page says |
| --- | --- |
| `incorrect_cvc`, `incorrect_zip`, `incorrect_number` | “The security code does not fit this card. Please type it again.” The field is marked |
| `expired_card` | “This card has ended. Please use another one.” |
| `insufficient_funds` | “Your bank says there is not enough on this card.” |
| The bank's own check was not passed or was closed (2.11, App 4.28) | “Your bank could not confirm that it is you.” |
| Everything else, also `lost_card`, `stolen_card` and `fraudulent` | “Your bank declined this card. Try another card or call the number on the back.” Drawn. Stripe asks that nobody is told more in these three cases. The change log keeps the code, for the person who answers |

## 5. We could not confirm it (6.11, 7.23, 10.8)

One of us looks at each license. For what it often is the words are ready on 10.8 (“What is it?”, `paperDoesNotFit`), and one of us puts in what stands on this paper. The owner reads exactly that, in an email and on the page.

| What we see | We write |
| --- | --- |
| Cut off or not sharp | “The photo is cut off or not sharp, so we cannot read all of it. Please send it once more, with all four corners in the picture.” |
| It has ended | “This one has ended. Send the new one, and we check it the same day.” |
| Another name | “The license has another name than your page. Which one is right? Change the name here, or send the license that goes with it.” |
| Another address | “The license is for another address than your page. Where do you roast? We need the one for that place.” |
| Another kind of license | “This is another kind of license. We need the one for food.” |
| Wholesale only | “This license is for wholesale. People at home buy from you here, and that counts as retail. Please send the one for retail food.” Which one that is in each town: `OWNERS.md`, part 3 |
| A shared kitchen | “This is the license of the kitchen in which you roast. Please send the one in your own name.” |

The receipt of a renewal is a paper of its own: with it the old license counts 30 days longer (`RECEIPT_DAYS`). A kitchen at home: page 6.24, “Not yet, sorry”.

## 6. We cannot read this file (8.23, 8.24, 18.7)

| What came | The page says |
| --- | --- |
| A PDF or a picture | “This is a PDF. We need the numbers as CSV or Excel. Your shop system can export them.” |
| Over 20 MB | “This file is over 20 MB.” For orders also: “Take fewer months.” |
| No column with days, amounts or names | “Which column is “Day”? We did not find it in your file. Choose it below, then we can read the rest.” |
| Days that are written in another way | “We cannot read some of the days. They look like this: “13.04.27”. These lines are left out.” |
| No coffee in it | “57 lines, and no coffee among them. Is it the right file?” |
| Nothing new | “All 30 orders were here already. We compare order numbers, so uploading twice never counts twice.” |
| Days that were typed by hand | “You typed a number for some of these days. The file takes its place.” Only one of them can count |
| It ends in the middle of the week | The week stays “at least”, as on 18.11 |

## 7. A photo of a receipt (17.3)

| What we read | The page says |
| --- | --- |
| Nothing | “We could not read it. Type the payment yourself. The picture stays with it.” |
| No amount | “Amount: Not readable”, and the field on the next page is empty |
| Two amounts that could be the total | “Or $133.50. Two sums stand on it” |
| Another currency | “This is not in dollars. The paper says 148.60 EUR. When you add it, type how many dollars left your bank.” The field stays empty, so a sum in euros never counts as dollars. The same for a pound of green on such a paper |
| No receipt | “This does not look like a receipt. We may be wrong. You can still add it to the costs and type the rest.” |
| A payment that is there already | “This looks like a payment you typed”, with its name, day and amount |

## 8. What a coffee still needs (8.2, 8.5, 8.12, `missingToPublish` and `warningsFor`)

| Code | The page says | |
| --- | --- | --- |
| `name` | “Give it a name.” | It waits |
| `taste` | “Pick one of three tastes. Customers filter by it.” | It waits |
| `price` | “Set a price for one size.” | It waits |
| `roast_day` | “Without a day or a ready bag it cannot go on sale.” Drawn | It waits |
| `ingredients` | “A flavor was added. Write down what is in it: the law wants the list on the page.” | It waits |
| `organic_certificate` | “It says organic. Add the certificate, or take the word out.” | It waits |
| `no_photo` | “No photo yet. Until then customers see a bag in your color.” | It can go on sale |
| `unusual_price` | “The price is far from your other coffees. Is it right?” | It can go on sale |
| `leads_elsewhere` | “There is a web address in your text. Please take it out: people we bring should not be sent to another store.” | It can go on sale, and we look at it |

## 9. Nobody said where they are (1.27, App 10.7)

Everybody's first visit is like this. The home page is drawn (1.27). On all other pages:

| With an area | Without one |
| --- | --- |
| “Coffee near Logan Square” (1.3) | “Coffee in Chicagoland” |
| “The three closest roasters who take orders here.” (1.1) | “The next three in the whole city.” |
| “Nearest to Logan Square first” (1.8) | “The next roast first” |
| “Logan Square, 0.8 mi” | “Logan Square” |
| “Within 5 miles” (1.7) | The button is there. The first tap asks for the area (1.19) |
| “16 min walk” (App 5.6) | The address only |
| “Next roasts near you” (App 2.5) | “Next roasts in Chicagoland” |
| “No roaster near Logan Square sells one this week.” (1.18) | “No roaster in Chicagoland sells one this week.” |

## 10. A roaster who roasts almost every day

The drawn shops roast once or twice a week. At least twelve on our list say “roasted to order” or roast every weekday. The same pages, with these words:

| Page | One or two roast days | Three or more |
| --- | --- | --- |
| Next roasts, home (1.1, App 2.5) | One line for each roaster, with its next roast | The same: never two lines for one roaster |
| The schedule on the roastery's page (1.11, App 3.12) | Every roast of the next two weeks | “Roasts Monday to Friday. Order before the time shown and your coffee goes in that roast.” Then the next two, and the others behind “Eight more until Apr 29” |
| Follow (1.12, App 3.13) | “One email before each roast” | “One email a week, before a roast with a coffee you know” |
| Coffee (1.13) | “Roasts Tuesday, April 20” | “Roasts tomorrow, Friday, April 16” |

Orders can also close on the morning of the roast. The page then says that hour, like any other: “Order by 8:00 am today”.

## 11. The short address, the first time (8.9)

| When | The page says | Button |
| --- | --- | --- |
| Nobody has chosen it yet | “Choose your short address. It stands on your counter card, your bags and your Instagram. Because it is printed, it stays the same for good, also when you change your name.” The field holds what we suggest | Take “bluedoor” for good |
| Another shop has it | “Another shop has this one already.” | |
| It is one of our words | “We need this word ourselves. Please choose another one.” | |

## 12. A regular order that does not come right now (12.7, version 1.1)

The page always says why nothing comes, and what brings it back. Only one of these stands there at a time.

| When | The page says | Button |
| --- | --- | --- |
| They paused it, with an end | “Paused until Fri, May 14. Nothing is charged before that. We write to you when it goes on.” | Turn it on now |
| They paused it, without an end | “Paused until you turn it on. Nothing is charged before that.” | Turn it on now |
| Three turns without a card that works, or two accounts became one and the card did not come along | “It waits for a card that works. Nothing is charged, and nothing comes, until you pick one.” | Use another card |
| The coffee is over | “Blue Door does not have this coffee anymore. Nothing is charged. Pick another one, and it goes on.” | Pick another coffee |
| They get it by mail, and the shop does not ship anymore | “Blue Door does not mail coffee anymore. Nothing is charged. Pick it up there instead, and it goes on.” | Pick it up instead |
| They pick it up, and the shop has closed its counter | “Nobody can pick up at Blue Door anymore. Nothing is charged. Have it mailed instead, and it goes on.” | Have it mailed instead |
| What it waited for is there again | “Blue Door has this coffee again”, “Blue Door mails coffee again” or “You can pick up at Blue Door again”. “Nothing is charged until you turn it on.” | Turn it on now |
| Sold out | “Sold out right now. When Blue Door roasts it again, it goes on by itself.” | None |
| The shop takes a break | “Blue Door takes a break. When they are back, it goes on by itself.” | None |
| Stopped | “It has stopped. Nothing more is charged. You can start it again on the page of the coffee.” | See the coffee |
| The bank said no the day before | At the line of that roast: “Visa ending 6411 did not work. Use another one until Thu, Apr 29, 6:00 pm” | Use another |
| Orders for the roast closed while the page was open | “Orders for this roast have closed, so this one is on its way to you. Load the page again.” | None |

## 13. News to followers that cannot go out (13.2, version 1.1)

| When | The page says |
| --- | --- |
| Nobody follows the shop yet | “Nobody would get it yet. It goes to people who follow you and want news. They follow you on your page, or with your code by the register.” The button waits, a test can be sent |
| Two in 30 days | “You wrote twice in 30 days. The next one can go out after Sat, May 15, 9:12 am.” |
| No coffee is on sale | “No coffee can be bought right now. Put one on sale first, or write about closed days.” |
| A web address, an email or a phone number in the text | “Leave out web addresses, emails and phone numbers. The button leads to your page here.” |
| The shop takes a break | “Turn your orders on first, so somebody can buy it.” |
| “Take it back” a minute too late | “It went out a moment ago, so it cannot be taken back.” |

## 14. The scorecard (13.3, version 1.1)

| When | It says |
| --- | --- |
| Fewer than 20 orders | “Not enough orders yet. 19 orders so far. Everything counts from 20 orders on.” The four numbers stand below, without red |
| No order was due | “No order was due in these days.” |
| All goals are met | “In good standing. 97% ready on time, over 33 orders.” |
| A goal is missed | “One month under a goal.” For one of the first ten shops: “Nothing changes by itself. One of us calls you.” Later: “Nothing has changed yet. If it is still so in a month, your coffees stand behind the others until the number is back.” |
| Two months | “Two months under a goal. Your coffees stand behind the others in our lists until every goal of the last 30 days is met.” |
| Three months | “Three months under a goal. Only people who have bought from you or follow you see your coffees in our lists, until every goal of the last 30 days is met. Your own page works as always.” |
| Nobody reported a problem | “Nobody asked” in the row of answers, and the goal is met |

A share is rounded, but never over its goal: 94.96% stays 94.96%, because “95%” would say that the goal is met.

## 15. A gift that waits for its friend (12.9, 12.12, 3.1, 7.8, version 1.2)

| When | It says |
| --- | --- |
| Paid, and Min says where it goes | “Thanks, Dana. We wrote to Min.” The order: “We asked Min where it goes. With an answer by Mon, Apr 19, 6:00 pm it goes in the roast of Tue, Apr 20. Otherwise it waits for the next one. Without an answer by Thu, Apr 29 you get your money back.” In the list: “Waits for Min” |
| Paid, and the giver typed the address | “Thanks, Dana. It is in the next roast. Your card goes in the box, and no price. We write to you when Joon has it, and to nobody else.” |
| The email to the friend came back | “Our email to Min came back. mni@example.com does not work. Write to another address, or tell us yourself where it goes.” |
| Three letters today, or eight in all | “It went out several times already. Do you know the address? Then tell us yourself.” |
| The friend has answered | Friend: “Thanks, Min. We know where it goes. It roasts Tue, Apr 20 and arrives Apr 23 to 24.” Giver, by email: “Min said where your gift goes.” The order says the city |
| The giver typed the address after all | On the page of the friend: “It is all settled. Dana has told us where it goes. There is nothing to do.” |
| An older link, or a wrong one | “This link does not work anymore. There may be a newer email from us, and only the link in the newest one works.” |
| The friend lives where the shop does not ship | “Blue Door Roasters ships within Illinois only. Is there a door there that works for you? If not, tell Dana, and they get their money back.” |
| Nobody answered for 14 days, or no roast is left | Giver: “Min did not answer, so your money is back.” Friend: “This one does not come anymore. Nothing was sent, and there is nothing to do. If you wonder why, ask Dana.” |
| The shop, before the answer | “A gift that waits for an address. Please do not roast for it yet.” On the roast plan: “A gift waits for an address: 1 Ethiopia Guji Hambela. Their place is kept, and they are not in these amounts yet.” |
| The shop, after it | “A gift from Dana Kim for Min Park. Put the card in the box, and nothing with a price.” |
| No note was typed | The card says “Coffee for you, Min.” and the name of the giver |

## 16. Numbers that come in by themselves, and do not (18.6, 18.7, 17.9, version 1.2)

| When | The page says | Button |
| --- | --- | --- |
| We have no account at Square yet, or Stripe has not switched the banks on | Only the name and what it brings | Tell me when |
| The other company does not answer | “Shopify does not answer. Since Thu, Apr 15, 9:00 am. We ask again every hour, and nothing is lost.” | |
| It does not let us in anymore | “Shopify does not let us in anymore. Somebody took the app out of your store, or it has a new secret. Connect it again, and what is missing comes in.” Square: “Somebody took us out there, or the sign-in has run out.” | Connect again |
| The bank wants a new sign-in | “Your bank wants you to sign in again. Banks ask for this from time to time. Then what is missing comes in.” | Connect again |
| Whoever connected it has left the team | “Whoever connected Shopify is not on the team anymore. So we do not read there now. Connect it yourself, and what is missing comes in.” | Connect again |
| Another source hands in the same place already | “Your website is connected already.” | |
| The key does not open the store (18.13) | “It does not open yet”, and one of the sentences of `KEY_PROBLEMS`: another account, not installed, a wrong key, it may not read orders, one more yes for customer data, no names | Connect my store |
| The address is no store | “We find no store at this address. It ends in myshopify.com.” | |
| A customer asks, and nothing is known (15.7) | “You know nothing about omar@example.com from there. That is your answer.” | |
| No account was ticked at the bank | “You did not pick an account, so nothing is connected.” | |

## 17. Cafés and offices (group 13, version 1.2)

| When | The page says |
| --- | --- |
| A coffee of the last order is gone | “Something is not on the list anymore. One coffee of your last order is gone. The rest stands below.” |
| Nobody brings 5 lb bags there | “No roaster brings 5 lb bags to your address yet.” |
| An event is too close for this roaster | “Too late for Cedar & Sons. They would have to know by Thu, Apr 22, a week before the roast. Try another roaster.” |
| An event is more than four weeks away | “That is a while away. Roast days are known four weeks ahead. Ask Cedar & Sons from Fri, May 7 on.” |
| No roast fits the day | “No roast fits. Blue Door has no roast that is ready before that day. Try another roaster, or a later day.” |
| They resell, and no certificate is here | “Until then sales tax is added” |
| The certificate is here and nobody has looked | “Sent. A roaster looks at it before the tax falls away.” |
| An order ended without words of the roaster | “The roaster did not answer in time.” “There is no roast for it.” “The coffee is sold out.” |
| A bank transfer is on its way | Business: “Your bank is sending the money. We write to you when it is there, or if it does not get through.” Roaster: “It takes about four workdays.” |
| They say that they have paid the roaster | Business: “You said that it is paid. Blue Door looks at its bank and says here when it is there.” Roaster: “Look at your bank or your mail. When it is there, press ‘It arrived’.” |
| An invoice of ours is more than two weeks late | On every page of the business: “Invoice 1042 is more than two weeks late. You can order again as soon as it is paid. By card that is the same minute.” Button: Pay it |
| An invoice is late | “6 days late. It was due Thu, May 20.” To us: “Two weeks after that day, new orders wait until it is paid.” |

## 18. A roast to stop that nobody has from here (14.3)

The email about a batch that lost too much (5.63) leads to this page with the roast already chosen. If no order from here is from it: “Nobody has this roast from here, so there is no one we could write to. If bags of it left another way, call whoever got them.” Button: Choose another roast. If nothing was roasted for orders at all: “Nothing was roasted for orders from here in the last weeks, so there is nothing to stop.”

## 19. Before the first city opens

A new installation has no open city. There is one page with the picture of the first page, the policies, “How it works”, help, and a way to sign in. Everything that sells something leads to that one page, and the menu does not name it.

- Title: “Fresh coffee from Chicago roasters, soon.”
- Text: “Every bag shows the day it was roasted, or the day it will be. We are getting ready, and nothing can be ordered yet.”
- Only once one of us has pressed “Say that Chicagoland opens soon” (10.16): a field for an email and “Tell me when Chicagoland opens”. After it: “We will tell you.” On the day it opens they get the email of 5.9.

## 20. A shop that has left (7.1, 9.6)

Nothing opens again by a button of theirs, so no page offers one. “Take orders again” (7.23) and the switch on 8.6 are gone.

| When | Today (7.1) | Stop selling here (9.6) |
| --- | --- | --- |
| The last day for new orders is over | “New orders have ended.” “Sat, May 15 was the last day. What is paid goes on, and then your last money comes.” Button for an owner: What comes next | “New orders have ended. We finish what is paid, and then your last money comes.” |
| Everything is paid | “This shop is closed here.” “Everything is paid. Your numbers, statements and files stay open to you.” Button for an owner: Your numbers and files | “Everything is paid. Do you want to come back one day? Write to us.” Each step is done |

The last email (5.40) leads to the files if they asked for them. A break that was planned over the last day does not end, and nobody who waits for them hears “They are back”.

## 21. Leaving while something is open (4.7)

What is on its way still arrives, and that is drawn. The other cases:

| When | The page says |
| --- | --- |
| A report has no answer yet, or money is on its way back | “You have 2 orders that are not finished. Your coffee, our answers, and money that goes back to you still arrive. We keep your name, email, and address for them until 14 days after the last one. Everything else goes today.” |
| In another window their bank asks something about a payment | Nothing. That question leads nowhere from now on, and nothing is charged |
| Their bank is thinking about a payment, or a regular order is charged in this very moment | “Your bank is looking at a payment of yours right now. Please try again in a few minutes.” |

## 22. A stopped roast, and nothing to choose (3.34, 5.58)

| When | “Your money” says |
| --- | --- |
| They had their money for this bag before | “You have had it back already, so there is nothing to choose” |
| They got a new bag for it before | “You got a new bag for it already, so there is nothing to choose” |

Both buttons are gone. The shop that types ready bags of a roast it has stopped (8.3): “You stopped this roast. Nobody can buy a bag of it, unless you say that the coffee is fine again.”

**It was a false alarm.** 3.34: “Your Ethiopia Guji Hambela is fine after all”, “We looked into the bags roasted on Tue, Apr 20, and nothing is wrong with them. Sorry for the scare!” The line about the money stays, and so do both buttons as long as nothing is chosen. 3.36: “It was a false alarm”. 14.4: “This coffee is on sale again. Whoever was told gets the new bag or the money all the same.”

**At the top of the page of a roastery, and of the coffee, for 30 days** (1.11, 1.15, 1.4): “Do not drink Ethiopia Guji Hambela roasted Tue, Apr 20. Only bags with this roast date. What to do if you have one”.

## 23. Facts that are only guessed or not all there

| Page | When | Text |
| --- | --- | --- |
| Roast plan (7.2) | Nobody has weighed or typed how much a coffee loses in the roaster | “Coffee gets lighter in the roaster. For House Espresso we took what is usual for its roast. Weigh your batches, and soon we use your own number.” |
| One coffee (15.4) | The shop types one number a week for a place | “Not all of it is here. For your counter you type one number a week, and it does not say which coffees were in it.” The title says “at least” |
| Customers they had before (8.9) | Lines without an email address | “2 lines had no email address, so nobody was added for them.” |
