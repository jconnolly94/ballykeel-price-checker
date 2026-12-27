import { useState, type ReactNode } from "react";
import type { Part } from "../../server/parse-parts";
import type { UndoReview } from "../../server/undo-import";
import type { ImportPreview } from "../../server/preview-import";
import { priceChange } from "./price-change";

const pageSize = 10;
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
const count = (n: number) => n.toLocaleString("en-IE");

type GroupProps<T> = {
  title: string;
  items: T[];
  warning?: "skipped" | "zero";
  expanded?: boolean;
  children: (items: T[]) => ReactNode;
};

function Group<T>({ title, items, warning, expanded, children }: GroupProps<T>) {
  const [offset, setOffset] = useState(0);
  if (!items.length) return null;
  const end = Math.min(offset + pageSize, items.length);
  return (
    <details className={warning ? `review-group warning ${warning}` : "review-group"} open={expanded}>
      <summary>
        {warning && (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
            {warning === "skipped"
              ? <><circle cx="12" cy="12" r="9" /><path d="M8 12h8" /></>
              : <path d="M12 3 1.8 21h20.4L12 3ZM12 9v5m0 3v.1" />}
          </svg>
        )}
        {title}
      </summary>
      {children(items.slice(offset, end))}
      {items.length > pageSize && (
        <div className="paginator">
          <span aria-live="polite">{count(offset + 1)}–{count(end)} of {count(items.length)}</span>
          <button disabled={!offset} onClick={() => setOffset(offset - pageSize)}>Previous</button>
          <button disabled={end === items.length} onClick={() => setOffset(end)}>Next</button>
        </div>
      )}
    </details>
  );
}

export function SkippedParts({ issues, saved = false }: { issues: ImportPreview["issues"]; saved?: boolean }) {
  const parts = count(issues.length) + (issues.length === 1 ? " part" : " parts");
  const title = parts + (saved ? " skipped" : " will be skipped");
  return (
    <Group title={title} items={issues} warning="skipped" expanded>
      {(items) => (
        <>
          <p>Existing prices and stock stay unchanged. Make corrections in the original spreadsheet.</p>
          <ul className="issues">
            {items.map((issue, index) => (
              <li key={index}>
                <strong>{issue.partNumber ?? "Missing part number"}</strong>
                <div>{issue.message}{issue.stockWarning && <b>{issue.stockWarning}</b>}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Group>
  );
}

type Entry = Part | ImportPreview["updates"][number];

function PartTable({ items, undo = false }: { items: Entry[]; undo?: boolean }) {
  const price = undo ? "Restored price" : "New price";
  const stock = undo ? "Restored stock" : "New stock";
  const changes = "proposed" in items[0];
  return (
    <table className={changes ? "part-comparison updates" : "part-comparison"}>
      <thead>
        <tr>
          <th>Part</th>
          {changes && <th>Current price</th>}
          <th>{changes ? price : "List price"}</th>
          {changes && <th>Change</th>}
          {changes && <th>Current stock</th>}
          <th>{changes ? stock : "Stock"}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((entry) => {
          const part = "proposed" in entry ? entry.proposed : entry;
          const old = "current" in entry ? entry.current : null;
          return (
            <tr key={part.partNumber}>
              <th scope="row">
                <div className="part-identity">
                  <strong>{part.partNumber}</strong>
                  <span>
                    {old && old.description !== part.description && <del>{old.description}</del>}
                    {part.description}
                  </span>
                </div>
              </th>
              {old && <td data-label="Current price">{money.format(old.listPriceCents / 100)}</td>}
              <td data-label={old ? price : "List price"}
                data-changed={old && old.listPriceCents !== part.listPriceCents}
                className={part.listPriceCents === 0 ? "zero-price" : undefined}>
                <strong>{money.format(part.listPriceCents / 100)}</strong>
              </td>
              {old && (
                <td data-label="Price change" className="change-cell">
                  <span className={part.listPriceCents < old.listPriceCents ? "price-drop" : undefined}>
                    {priceChange(old.listPriceCents, part.listPriceCents)}
                  </span>
                </td>
              )}
              {old && <td data-label="Current stock">{count(old.stock)}</td>}
              <td data-label={old ? stock : "Stock"} data-changed={old && old.stock !== part.stock}>
                <strong>{count(part.stock)}</strong>
                {part.stock === 0 && <span className="stock-note sold-out">Out of stock</span>}
                {old?.stock === 0 && part.stock > 0 && <span className="stock-note">In stock</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

type UndoProps = {
  review: UndoReview;
  pending: boolean;
  cancel: () => void;
  confirm: () => void;
};

export function ReviewUndo({ review, pending, cancel, confirm }: UndoProps) {
  const { restore, remove } = review;
  return (
    <div className="review-sheet">
      <Group items={restore} title={count(restore.length) + " to restore"} expanded>
        {(items) => <PartTable items={items} undo />}
      </Group>
      <Group items={remove} title={count(remove.length) + " to remove"} expanded>
        {(items) => <PartTable items={items} />}
      </Group>
      <footer className="review-actions undo-actions">
        <p>
          <strong>This undoes the entire import.</strong>
          {remove.length > 0 && " Removed parts will disappear from garage searches."}
          {restore.length + remove.length > 1 && " To fix a single price, upload a corrected file instead."}
        </p>
        <button className="secondary" disabled={pending} onClick={cancel}>Cancel</button>
        <button className="undo-confirm" disabled={pending} onClick={confirm}>
          {pending ? "Undoing…" : "Undo import"}
        </button>
      </footer>
    </div>
  );
}

function changes(total: number) {
  return count(total) + (total === 1 ? " change" : " changes");
}

type CheckProps = { preview: ImportPreview; cancel: () => void; next: () => void };

export function CheckIssues({ preview, cancel, next }: CheckProps) {
  const { updates, newParts, unchanged, issues, zeroPricePartNumbers } = preview;
  const total = updates.length + newParts.length;
  const zeros = zeroPricePartNumbers.length;
  return (
    <div className="review-sheet issue-sheet">
      <SkippedParts issues={issues} />
      <Group items={zeroPricePartNumbers} warning="zero" expanded
        title={zeros === 1 ? "Check the €0.00 price" : "Check " + count(zeros) + " prices of €0.00"}>
        {(numbers) => (
          <p>
            <strong className="part-numbers">{numbers.join(" · ")}</strong>
            Garages will see €0.00 for {zeros === 1 ? "this part" : "these parts"}.
            {total > 0 && " Continue only if that’s correct."}
          </p>
        )}
      </Group>
      <footer className="review-actions">
        <p>
          {total ? "You can still cancel after reviewing the changes." : "There are no changes to save."}
          {!total && unchanged.length > 0 && " " + count(unchanged.length) + " unchanged."}
        </p>
        <button className="secondary" onClick={cancel}>Choose another file</button>
        {total > 0 && <button className="primary" onClick={next}>
          Review {changes(total)} <span aria-hidden="true">→</span>
        </button>}
      </footer>
    </div>
  );
}

type ReviewProps = {
  preview: ImportPreview;
  pending: boolean;
  cancel: () => void;
  back?: () => void;
  save: () => void;
};

export function Review({ preview, pending, cancel, back, save }: ReviewProps) {
  const { updates, newParts, unchanged, issues, zeroPricePartNumbers } = preview;
  const total = updates.length + newParts.length;
  // The preview also flags €0.00 prices already in the catalogue.
  const zeroChanges = zeroPricePartNumbers.length - unchanged.filter((part) => part.listPriceCents === 0).length;
  return (
    <div className="review-sheet">
      <Group items={updates} title={count(updates.length) + " to update"} expanded={updates.length <= pageSize}>
        {(items) => <PartTable items={items} />}
      </Group>
      <Group items={newParts} title={count(newParts.length) + " to add"} expanded={!updates.length && newParts.length <= pageSize}>
        {(items) => <PartTable items={items} />}
      </Group>
      <Group items={unchanged} title={count(unchanged.length) + " unchanged"}>
        {(items) => <PartTable items={items} />}
      </Group>
      <footer className="review-actions">
        <p>
          {!total && "There are no changes to save."}
          {total > 0 && !back && "Only additions and updates will be saved."}
          {issues.length > 0 && count(issues.length) + (issues.length === 1 ? " part" : " parts") + " will be skipped."}
          {zeroChanges > 0 && <strong> {changes(zeroChanges)} at €0.00.</strong>}
        </p>
        {back && <button className="back" disabled={pending} onClick={back}>Back to issues</button>}
        <button className="secondary" disabled={pending} onClick={cancel}>{total ? "Cancel" : "Choose another file"}</button>
        {total > 0 && <button className="primary" disabled={pending} onClick={save}>
          {pending ? "Saving…" : "Save " + changes(total)}
        </button>}
      </footer>
    </div>
  );
}
