-- The answers we start with (Web 10.26). Everybody of us can change them there, and add others.
-- A word in braces is filled in from the order somebody writes about. `packages/words/src/ours.ts` holds the list.

insert into saved_answer (about, body) values
  ('Where is my order?',
   E'Hi {name}, thanks for asking.\n\n{coffee} from {shop} {ready}. The page of order {order} always shows where it is, with the tracking link once it is on its way.\n\nShould it be three days late, you choose: your money back, or new bags.'),
  ('They could not find my bag',
   E'Hi {name}, I am sorry. That should not happen.\n\nIf you are still at the counter, open order {order} and tap “Something is wrong”, then “They could not find my bag”. {shop} sees it on its screen at once and answers within minutes. If it does not turn up, you choose a new bag or your money back.'),
  ('The wrong grind',
   E'Hi {name}, sorry about that.\n\nOpen order {order}, tap “Something is wrong” and choose “The wrong grind”. You pick a new bag or your money back, and it is decided at once. You can keep the first bag.'),
  ('It tastes burnt or stale',
   E'Hi {name}, sorry to hear that. No bag should taste like that.\n\nCoffee needs a few days of rest after its roast, and the page of order {order} shows from when yours is at its best. If it still tastes burnt or old by then, tap “Something is wrong” there. You get a new bag or your money back.'),
  ('I do not like it',
   E'Hi {name}, thank you for telling us.\n\nOpen order {order}, tap “Something is wrong” and choose “I do not like how it tastes”. We first give you one tip, because a small change of the grind often helps. If it does not, you get the money for the bag back, once.'),
  ('Can I still cancel?',
   E'Hi {name}, yes, until the order-by time that stands on order {order}. There is a button for it, and the money goes back at once.\n\nAfter that time {shop} is roasting it for you. Then a friend can pick it up with your code, or you have it shipped.'),
  ('I was charged twice',
   E'Hi {name}, I looked at order {order}. You paid once.\n\nWhen a card is checked, some banks show the same amount a second time for a few days, as a hold. Nobody takes that money, and it goes away by itself. If it is still there after 7 days, write to me here and I ask the bank with you.'),
  ('A roastery asks about its payout',
   E'Hi {name}, you find it under “Payouts”. Open the statement of that Friday: it lists every order with what the customer paid, our commission, and what went to your bank.\n\nIf one line does not make sense, send me its number and I explain it.')
on conflict (about) do nothing;
