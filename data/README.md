# Roastery research data

`chicagoland_roasteries_2026-11-12.csv`: 123 Chicagoland roasteries (51 city, 72 suburban), the seed for the directory in M6.

Every value was read from the roastery's own website by a script on 2026-11-11 and 2026-11-12. **No row has been checked by a person.** Do not publish a listing from this file without checking it first.

`status` column:

- `auto_extracted_unverified`: a street address was found. Still needs a human check.
- `partial_needs_manual_check`: some contact details, no street address.
- `needs_manual_check`: nothing found in the text of the pages read.
- `not_collected`: no website, or the site did not load.

Four more roasteries known only from another site's menu are not in this file.
