import { useState, type ReactNode } from "react";
import type { Part } from "../../server/parse-parts";
import type { ImportPreview } from "../../server/preview-import";

const pageSize = 10;
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
const count = (n: number) => n.toLocaleString("en-IE");

type GroupProps<T> = {
  title: string;
  items: T[];
  warning?: boolean;
  expanded?: boolean;
  children: (items: T[]) => ReactNode;
};

function Group<T>({ title, items, warning, expanded, children }: GroupProps<T>) {
  const [offset, setOffset] = useState(0);
  if (!items.length) return null;
  const end = Math.min(offset + pageSize, items.length);
  return (
    <details className={warning ? "review-group warning" : "review-group"} open={expanded}>
      <summary>{title}</summary>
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
    <Group title={title} items={issues} warning expanded>
      {(items) => (
        <>
          <p>Existing prices and stock stay unchanged. Correct the spreadsheet and upload it again.</p>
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
    <table className="part-comparison">
      <thead>
        <tr>
          <th>Part</th>
          {changes && <th>Current price</th>}
          <th>{changes ? "New price" : "List price"}</th>
          {changes && <th>Stock now</th>}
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
              <td data-label={old ? "New price" : "List price"}>
                <strong>{money.format(part.listPriceCents / 100)}</strong>
              </td>
              {old && <td data-label="Stock now">{count(old.stock)}</td>}
              <td data-label={old ? "New stock" : "Stock"}><strong>{count(part.stock)}</strong></td>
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
  return (
    <>
      <p className="intro">{name} · List prices exclude VAT. No changes saved yet.</p>
      <div className="review-sheet">
        <SkippedParts issues={issues} />
        <Group items={zeroPricePartNumbers} warning expanded
          title={"Check " + count(zeroPricePartNumbers.length) + (zeroPricePartNumbers.length === 1 ? " price" : " prices") + " of €0.00"}>
          {(numbers) => (
            <>
              <p>Garages will see €0.00. Save only if this is the intended price.</p>
              <p className="part-numbers">{numbers.join(" · ")}</p>
            </>
          )}
        </Group>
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
          <p>{total ? "Only additions and updates will be saved." : "There are no changes to save."}</p>
          <button className="secondary" disabled={pending} onClick={cancel}>{total ? "Cancel" : "Choose another file"}</button>
          {total > 0 && <button className="primary" disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save " + changes}
          </button>}
        </footer>
      </div>
    </>
  );
}
