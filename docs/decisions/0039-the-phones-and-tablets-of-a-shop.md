# 0039 The phones and tablets of a shop

December 2026. Drawn as roasters 1.7, 8.7, 8.10 and 12.1 to 12.18.

**What.** A tablet can belong to a shop. It is added with a code: the tablet shows it, somebody who leads the shop holds a phone over it and says yes. From then on it has an account of its own (`shop_device.user_id`), works as staff, and stays when a person leaves. It never sees an amount of money.

**"It is me."** Whoever needs more on that tablet taps their name, and says yes on their own phone. For ten minutes the tablet can do what this person can (`acts_for`, `acts_until`). Nobody types a password at a counter. Without the phone, six numbers by email. In "What happened" it still says which tablet it was.

**Only a person** may do what cannot be taken back or speaks for the shop: stop a roast, move one, write to a customer, add another device. Such a call has `person: true`, and the door asks for "It is me" first.

**Who may write to a customer** is a switch beside each person of the staff. Until now our server never asked for it.

**Notices of a team** go to the second app only, and each to the right people: a table of who hears what (docs/JOBS_AND_MESSAGES.md, "To the team of a shop"). What is true is read when the notice leaves, and when it is no longer true, it leaves the phones again. Ten lines can be switched off. A vacation keeps a phone quiet until its last day, "Off today" until the next morning.

**A tablet that is silent** while the shop is open is told to the owner after five minutes, once a day. Until it is back the phones ring as if there were none. Our own page about a shop shows its tablets, too, so we see what is wrong when somebody calls.

**We also looked at**

- *Everybody signs in on the tablet.* Then the owner's numbers stand at the counter, or nobody signs in and everybody works as the owner.
- *A PIN for each person*, as registers do it. One more secret that is written on the wall within a week. A phone is in the pocket already.
- *A session without an account for a tablet.* Every rule of our database goes by who somebody is. With an account all of them hold for a tablet, too, and nothing had to be written twice.

**What follows.** A device that was signed out is a stranger at once. Only what was tapped on it before that is still taken, for three days. A page of the website that the app opens is signed in by a link that works once (`web_link`), and on a tablet it ends together with "It is me".
