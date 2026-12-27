# Ballykeel price checker

## Local checks

Tested with Node.js 22.12.0 and npm 10.9.2.

```sh
npm ci
npm run typecheck
npm test
```

Vitest opens a fresh in-memory SQLite database for each test. The tests use the same schema as the file-backed database.

## Data model

Each garage has one login. The brief does not require separate logins for individual employees, so the garage's price level belongs to its account. SQLite requires a garage to have a Bronze, Silver or Gold level and staff to have no level.

The catalogue holds one entry per part number. List prices are stored in whole euro cents excluding VAT. Stock is a non-negative count, and zero means out of stock.

## Parts CSV

[The sample file](examples/parts.csv) contains four usable parts and two parts to correct. BRK-1042 has conflicting prices and EXH-7710 has no price. Fix the original spreadsheet before uploading it again.

- Include the four headings `part_number`, `description`, `list_price` and `stock` in any order. Enclose descriptions containing commas in double quotes.
- Part numbers are trimmed and converted to uppercase. If a number appears more than once, all its entries are skipped so file order never decides the price.
- Use non-negative euro amounts with up to two decimal places and whole, non-negative quantities. A blank price is an error. Zero stock is valid.
- A missing value or an incorrect number of columns affects only that entry. Missing headings or unreadable quoting block the file because the fields cannot be safely identified.

The preview compares each valid part with the catalogue by part number. It shows new parts, changes to price, stock or description, unchanged parts and problems to correct. Previewing saves nothing. A value can pass validation and still be wrong, so check the proposed changes against the intended spreadsheet.
