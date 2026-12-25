# 0011 Small tools of our own

December 2026. Accepted.

**What.** Charts are SVG from our own components, each with the table behind it. CSV and Excel files are read by our own reader, folders for the accountant are written by our own ZIP writer. The store of a shop is read from its public `products.json`.

**Why.** Each of them is one file for the one thing we need. The chart libraries draw everything and say nothing to a screen reader. The Excel libraries are the largest thing in a server that opens files of strangers, and have had holes. A shop’s public list needs no permission, no key and no contract.

**We also looked at** Recharts, visx, SheetJS, ExcelJS, archiver, and the app stores of Shopify and Square (version 1.2, for what is not public).

**What follows.** A file with formulas, colors or several sheets is read for its values, first sheet with a table. If a second thing were needed from one of them, we look at a library again.
