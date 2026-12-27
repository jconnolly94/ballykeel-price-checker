# Ballykeel price checker

## Local setup

Tested with Node.js 22.12.0 and npm 10.9.2. Run these commands from the project directory.

```sh
npm ci
npm run setup
npm run dev
```

Open [Ballykeel Motor Factors](http://127.0.0.1:3000) and sign in with a demo account below. Stop the local server with Ctrl+C.

Setup creates `ballykeel.sqlite` locally. Running it again adds missing demo accounts and preserves existing passwords, price levels and parts. The catalogue starts empty. Use the staff account to import [examples/parts.csv](examples/parts.csv).

### Demo logins

| Account | Username | Password | Initial level |
| --- | --- | --- | --- |
| Ballykeel parts desk | `staff` | `Desk-47` | Staff |
| River Garage | `river` | `River-21` | Bronze |
| Hill Garage | `hill` | `Hill-32` | Silver |
| Bay Garage | `bay` | `Bay-43` | Gold |

These credentials are public and intended for a local demonstration only. Keep the database file out of the submission.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

Vitest opens a fresh in-memory SQLite database for each test. The tests use the same schema as the file-backed database.

### Browser tests

After `npm ci`, install the Playwright browser once and run the three end-to-end tests.

```sh
npx playwright install chromium
npm run test:e2e
```

The command builds the app, starts its own server on port 3107 and imports the sample through the staff screen. Leave that port free. Each run uses a fresh SQLite file under `.next/` and leaves the demo database alone.

The three tests check that garages opening the same URL get their own prices, that a staff change takes effect on the next search without another sign-in, and that staff can cancel or undo Friday’s price mistake. The first test also checks that a garage opening the staff page returns to its own search screen.

## Data model

Each garage has one login. The brief does not require separate logins for individual employees, so the garage's price level belongs to its account. SQLite requires a garage to have a Bronze, Silver or Gold level and staff to have no level.

The catalogue holds one entry per part number. List prices are stored in whole euro cents excluding VAT. Stock is a non-negative count, and zero means out of stock.

## Credential checks

Passwords are hashed with Node’s asynchronous scrypt and a fresh 16-byte random salt per password. The stored value includes a version, the salt and the hash. An unknown username and a wrong password both run scrypt and return the same error. A successful check returns only the account ID to the server.

## Sessions

The sign-in form is shared by staff and garages. The server chooses a destination from the signed-in account and checks access again when a protected page is opened. The browser stores only the random session token in an HttpOnly, SameSite=Lax cookie. Production builds also set Secure. Local development uses HTTP on the loopback address.

Each successful sign-in starts a fresh nine-hour session to cover a working day including lunch. Signing in at 08:30 gives access until 17:30. Activity does not extend the deadline. Sign out before leaving a shared computer.

SQLite stores the token hash, account ID and expiry. Each lookup checks the time and reads the current account, so a change of price level takes effect on the next request. Signing out revokes only the current session. Expired sessions are rejected immediately and removed on the next successful sign-in.

## Parts CSV

Sign in as staff and choose or drop a UTF-8 CSV up to 1 MB. This limit keeps the in-memory preview small. If any parts will be skipped or have a zero price, check these first. Choose another file to correct the spreadsheet or continue to **Review changes**. Clean files go straight to review. Expand a group to review ten parts at a time. Moving between issues and review saves nothing. Only **Save** applies the additions and updates. The confirmation shows the totals and any parts still needing correction.

[The sample file](examples/parts.csv) contains four usable parts and two parts to correct. BRK-1042 has conflicting prices and EXH-7710 has no price. Fix the original spreadsheet before uploading it again.

- Include the four headings `part_number`, `description`, `list_price` and `stock` in any order. Enclose descriptions containing commas in double quotes.
- Part numbers are trimmed and converted to uppercase. If a number appears more than once, all its entries are skipped so file order never decides the price.
- Use non-negative euro amounts with up to two decimal places and whole, non-negative quantities. A blank price skips the part. Zero stock is valid.
- A missing value or an incorrect number of columns affects only that entry. Missing headings or unreadable quoting block the file because the fields cannot be safely identified.

The preview flags €0.00 list prices for staff to check. Staff can still confirm them, in which case garages see €0.00. This is a provisional business rule. Ask Ballykeel whether zero means a free part, a request to call the counter or a spreadsheet error before changing how these prices are handled.

Only staff can preview or confirm an import. Both operations check the current session and role on the server. If the session ends, sign in and preview the file again.

The preview compares each valid part with the catalogue by part number. It shows new parts, changes to price, stock or description, unchanged parts and problems to correct. Previewing saves nothing. A value can pass validation and still be wrong, so check the proposed changes against the intended spreadsheet.

### Friday price check

After importing the sample, preview [friday-mistake.csv](examples/friday-mistake.csv). The battery BAT-0075 drops from €112.00 to €11.20 (−90%). The price is valid, so the app shows the change for staff to judge. Choose **Cancel**. River Garage on Bronze still sees €100.80 excluding VAT.

The percentage compares the new list price with the current one. A drop to zero is −100%. A rise from zero shows “From €0.00” because there is no percentage to calculate. Unchanged prices are labelled separately.

### Confirming an import

If a skipped part has a reliable stock count that differs from the catalogue, the preview warns staff which quantity and list price will remain and whether garages will see it as in stock. A missing price prevents the entire part from being updated, even if its stock has dropped to zero.

Confirmation saves only the additions and updates shown in the preview. Parts with reported problems, unchanged parts and parts missing from the spreadsheet are left alone. Correct the original file and preview it again to resolve problems.

- A server-generated review token covers the staff session, filename, CSV, catalogue in part-number order and latest import status. The server rebuilds the preview inside a SQLite write transaction. If the file or catalogue differs, staff must review again.
- If any planned write fails or silently affects no part, the whole import rolls back. No partial changes are saved. A successful confirmation reports how many parts were added, updated, unchanged and skipped.
- This local app assumes one server process and a catalogue small enough to compare in memory. Restarting the process invalidates outstanding previews. An upload never deletes missing parts.

### Undo the last import

If the wrong file was saved, staff can choose **Review and undo import** on the confirmation screen or under **Last import**. Check the prices, descriptions and quantities to restore and the new parts to remove. Cancel leaves everything as it is. **Undo import** reverses the whole file. For a single error among otherwise correct changes, upload a corrected spreadsheet instead.

Try saving the Friday example after the sample file. River’s next battery search shows €10.08. Undo the Friday import and the same garage sees €100.80 on its next search. Undo cannot retract a price already seen.

SQLite records the filename, staff account, time and changed parts in the same transaction as the import. The server checks staff access and the exact reviewed import again before undo. If a newer import was saved, the file was already undone or any affected part no longer matches, the entire reversal is refused. Restoring parts, removing additions and recording who undid the import and when all succeed or fail together. Accounts, sessions and price levels are untouched. Only the latest successful import is eligible. Undo never makes an earlier file eligible.

## Staff catalogue

Open **Catalogue** to view the current parts, including parts absent from the last upload. The read-only list shows ten parts per page in part-number order, with list prices excluding VAT and exact stock. Opening it after an import or undo reads the updated catalogue from SQLite.

Search by any part of a number or description. Both staff and garage searches ignore case, including accented letters such as the ë in Citroën. The server checks staff permission before fetching list prices or stock counts. A garage opening the catalogue URL returns to its own search page.

## Garage price lookup

A signed-in garage can search by all or part of a part number or description. An exact part number comes first. The service returns up to 50 matches and tells the caller when a narrower search would help. An empty search returns no parts.

The server takes the garage and its current price level from the session and database. It reads only the search text from the query. A match includes the part number, description, the garage’s own ex-VAT price and whether it is in stock. To protect Ballykeel’s commercial terms, garage results omit the list price, price level, discount percentage and other garages’ prices. A percentage alongside the final price would let a garage estimate the underlying list price.

Bronze receives 10% off, Silver 15% and Gold 20%. We round the discounted price once to the nearest cent, rounding half a cent up. For a €9.95 oil filter, Bronze pays €8.96, Silver €8.46 and Gold €7.96.

To check isolation with the sample file and initial levels, sign in as `river` and open `/garage?q=FLT-0310&garageId=4&priceLevel=Gold`. The search still uses River's Bronze rate. In the browser's Network panel, inspect the document response. The only price for the filter should be €8.96. Sign out and open the same URL as `bay` to see €7.96.

## Changing a garage’s price level

Sign in as staff, open **Price levels** and type any part of the garage name. Matches narrow as you type. You can also browse ten garages at a time. Choose the new level beside the garage and select **Save**. The selector shows the discount off list price. Check the saved level under the garage name.

Only staff can list garages or change a price level. The server checks staff access again on save and updates only the selected garage. Its next search uses the new level without a fresh sign-in. Returning to a hidden garage tab refreshes the last submitted search. Any text still being typed stays in the input. A continuously visible page does not poll for changes.
