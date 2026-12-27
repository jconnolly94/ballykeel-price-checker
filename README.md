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
