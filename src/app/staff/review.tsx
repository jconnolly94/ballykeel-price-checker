import { useState, type ReactNode } from "react";
import type { Part } from "../../server/parse-parts";
import type { ImportPreview } from "../../server/preview-import";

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
          <p>Existing prices and stock stay unchanged. Fix and re-upload the CSV.</p>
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

function PartTable({ items }: { items: Entry[] }) {
  const changes = "proposed" in items[0];
  return (
    <table className={changes ? "part-comparison updates" : "part-comparison"}>
      <thead>
        <tr>
          <th>Part</th>
          {changes && <th>Current price</th>}
          <th>{changes ? "New price" : "List price"}</th>
          {changes && <th>Current stock</th>}
          <th>{changes ? "New stock" : "Stock"}</th>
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
              <td data-label={old ? "New price" : "List price"}
                data-changed={old && old.listPriceCents !== part.listPriceCents}
                className={part.listPriceCents === 0 ? "zero-price" : undefined}>
                <strong>{money.format(part.listPriceCents / 100)}</strong>
              </td>
              {old && <td data-label="Current stock">{count(old.stock)}</td>}
              <td data-label={old ? "New stock" : "Stock"} data-changed={old && old.stock !== part.stock}>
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

type ReviewProps = {
  name: string;
  preview: ImportPreview;
  pending: boolean;
  cancel: () => void;
  save: () => void;
};

export function Review({ name, preview, pending, cancel, save }: ReviewProps) {
  const { updates, newParts, unchanged, issues, zeroPricePartNumbers } = preview;
  const total = updates.length + newParts.length;
  const changes = count(total) + (total === 1 ? " change" : " changes");
  // The preview also flags €0.00 prices already in the catalogue.
  const zeroChanges = zeroPricePartNumbers.length - unchanged.filter((part) => part.listPriceCents === 0).length;
  return (
    <>
      <div className="intro review-intro">
        <strong>
          <svg width="16" height="18" viewBox="0 0 16 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M2 1h7l5 5v11H2zM9 1v5h5M5 10h6m-6 3h6" />
          </svg>
          {name}
        </strong>
        <span>No changes saved yet. List prices exclude VAT.</span>
      </div>
      <div className="review-warnings">
        <SkippedParts issues={issues} />
        <Group items={zeroPricePartNumbers} warning="zero" expanded
          title={"Check " + count(zeroPricePartNumbers.length) + (zeroPricePartNumbers.length === 1 ? " price" : " prices") + " of €0.00"}>
          {(numbers) => (
            <>
              <p><strong>Garages will see €0.00.</strong> Save only if this price is correct.</p>
              <p className="part-numbers">{numbers.join(" · ")}</p>
            </>
          )}
        </Group>
      </div>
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
            {total ? "Only additions and updates will be saved." : "There are no changes to save."}
            {zeroChanges > 0 && <strong> Includes {count(zeroChanges)} at €0.00.</strong>}
          </p>
          <button className="secondary" disabled={pending} onClick={cancel}>{total ? "Cancel" : "Choose another file"}</button>
          {total > 0 && <button className="primary" disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save " + changes}
          </button>}
        </footer>
      </div>
    </>
  );
}
