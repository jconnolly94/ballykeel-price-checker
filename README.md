# Ballykeel Motor Factors — Trade Price Checker

## Run locally

Tested with Node.js 22.12.0 and npm 10.9.2. Run these commands from the project folder.

```sh
npm ci
npm run setup
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). **Sign in as staff first** to load the sample parts into the empty catalogue.

## Test accounts

| Account | Username | Password | Initial price level |
| --- | --- | --- | --- |
| Ballykeel staff | `staff` | `Desk-47` | — |
| River Garage | `river` | `River-21` | Bronze |
| Hill Garage | `hill` | `Hill-32` | Silver |
| Bay Garage | `bay` | `Bay-43` | Gold |

## Quick walkthrough

1. **Import parts.** Choose [examples/parts.csv](examples/parts.csv). Two parts need corrections. Select **Review 4 changes**, then **Save 4 changes**. Open **Catalogue** to check list prices and stock.
2. **Look up a price.** Sign out and sign in as River Garage. Search for `FLT-0310` to see €8.96 ex VAT. Search for `WPR-2400` to see an out-of-stock item.
3. **Change a price level.** As staff, open **Price levels**, change Hill Garage from Silver to Gold and save. Hill’s next search for `FLT-0310` shows €7.96 instead of €8.46.
4. **Try the Friday mistake.** As staff, open **Parts import** and choose [examples/friday-mistake.csv](examples/friday-mistake.csv). The battery price drops 90% from €112.00 to €11.20. Cancel the import, or save it and select **Review and undo import**, then **Undo import**.
