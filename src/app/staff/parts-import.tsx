"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ImportPreview } from "../../server/preview-import";
import type { ImportSummary } from "../../server/confirm-import";
import type { LastImport, UndoReview } from "../../server/undo-import";
import { importParts, undoLastImport } from "./import-action";
import { fileProblem } from "./upload";
import { CheckIssues, Review, ReviewUndo, SkippedParts } from "./review";

type Stage =
  | { step: "choose"; error?: string; cancelled?: boolean }
  | { step: "issues" | "review"; file: File; preview: ImportPreview }
  | { step: "undo"; entry: LastImport; review: UndoReview }
  | { step: "undone"; name: string; restored: number; removed: number }
  | { step: "saved"; name: string; result: ImportSummary; issues: ImportPreview["issues"] };

const headings = {
  choose: "Import parts",
  issues: "Check these parts",
  review: "Review changes",
  saved: "Catalogue updated",
  undo: "Review undo",
  undone: "Import undone",
};

function needsAttention(preview: ImportPreview) {
  return preview.issues.length > 0 || preview.zeroPricePartNumbers.length > 0;
}

const timestamp = new Intl.DateTimeFormat("en-IE", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Dublin",
});

export function PartsImport({ last }: { last: LastImport | null }) {
  const [stage, setStage] = useState<Stage>({ step: "choose" });
  const [pending, startTransition] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [stage]);

  function handleError(result: { reason: string; error: string }) {
    if (result.reason === "sign-in-required" || result.reason === "forbidden") {
      window.location.replace(result.reason === "forbidden" ? "/garage" : "/");
      return;
    }
    setStage({ step: "choose", error: result.error });
  }

  function undo(entry: LastImport, reviewToken?: string) {
    startTransition(async () => {
      try {
        const result = await undoLastImport(entry.id, reviewToken);
        if (!result.ok) return handleError(result);
        if ("reviewToken" in result) {
          setStage({ step: "undo", entry, review: result });
        } else {
          setStage({ step: "undone", name: entry.fileName, restored: result.restored, removed: result.removed });
        }
      } catch {
        setStage({ step: "choose", error: "Couldn’t verify the last import. Refresh the page to check before trying again." });
      }
    });
  }

  function submit(file: File) {
    const problem = fileProblem(file);
    if (problem) return setStage({ step: "choose", error: problem });

    const form = new FormData();
    form.set("file", file);
    if (stage.step === "review") form.set("reviewToken", stage.preview.reviewToken);

    startTransition(async () => {
      try {
        const result = await importParts(form);
        if (!result.ok) {
          handleError(result);
        } else if ("reviewToken" in result) {
          setStage({ step: needsAttention(result) ? "issues" : "review", file, preview: result });
        } else if (stage.step === "review") {
          setStage({ step: "saved", name: file.name, result, issues: stage.preview.issues });
        }
      } catch {
        const error = stage.step === "review"
          ? "We couldn’t verify the save. Preview the file again to check the catalogue."
          : "We couldn’t preview the file. Check your connection and try again.";
        setStage({ step: "choose", error });
      }
    });
  }

  const hasIssues = (stage.step === "issues" || stage.step === "review") && needsAttention(stage.preview);
  const twoSteps = hasIssues && (stage.preview.newParts.length > 0 || stage.preview.updates.length > 0);
  const cancel = () => setStage({ step: "choose", cancelled: true });

  return (
    <div className="parts-import" aria-busy={pending}>
      <p className="eyebrow">
        {twoSteps ? "Step " + (stage.step === "issues" ? 1 : 2) + " of 2" : "Staff · Parts catalogue"}
      </p>
      <h1 tabIndex={-1} ref={title}>{headings[stage.step]}</h1>
      {(stage.step === "issues" || stage.step === "review") && (
        <div className="intro review-intro">
          <strong>{stage.file.name}</strong>
          <span>Nothing saved yet{stage.step === "review" && " · List prices exclude VAT"}</span>
        </div>
      )}
      {stage.step === "choose" && (
        <>
          <p className="intro">Check prices and stock before you save anything to the catalogue.</p>
          {stage.error && <p className="error" role="alert">{stage.error}</p>}
          {stage.cancelled && <p className="cancelled" role="status">Import cancelled. No changes were saved.</p>}
          <div className="upload-sheet">
            <label className="file-drop">
              <svg width="66" height="72" viewBox="0 0 66 72" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 4h29l13 13v48H12z" fill="white" />
                <path d="M41 4v14h13M20 24h15M20 33h26v22H20zM20 40h26m-26 7h26m-16-14v22" />
                <circle cx="51" cy="53" r="13" fill="var(--gold)" />
                <path d="M51 60V47m-6 6 6-6 6 6" />
              </svg>
              <strong>Drop your CSV file here</strong>
              <span className="file-hint">UTF-8 CSV · Up to 1 MB</span>
              <span className="primary" role="status">{pending ? "Please wait…" : "Choose CSV file"}</span>
              <input type="file" aria-label="Choose CSV file" accept=".csv,text/csv" disabled={pending}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) submit(file);
                }} />
            </label>
            <section className="file-guide">
              <h2>Spreadsheet format</h2>
              <p>Include these four headings in any order.</p>
              <table>
                <thead><tr><th>Heading</th><th>Example</th></tr></thead>
                <tbody>
                  <tr><th scope="row">part_number</th><td>FLT-0310</td></tr>
                  <tr><th scope="row">description</th><td>Oil filter VW 1.6 TDI</td></tr>
                  <tr><th scope="row">list_price</th><td>9.95</td></tr>
                  <tr><th scope="row">stock</th><td>140</td></tr>
                </tbody>
              </table>
              <p>Use euro prices excluding VAT and whole numbers for stock.</p>
            </section>
          </div>
        </>
      )}
      {stage.step === "choose" && last && (
        <section className="last-import">
          <div>
            <p>Last import · {timestamp.format(last.importedAt)} · {last.staffName}</p>
            <strong>{last.fileName}</strong> · {last.updated} updated · {last.added} added
          </div>
          <button className="secondary" disabled={pending} onClick={() => undo(last)}>Review and undo import</button>
        </section>
      )}
      {stage.step === "undo" && (
        <>
          <div className="intro review-intro">
            <strong>{stage.entry.fileName}</strong>
            <span>{timestamp.format(stage.entry.importedAt)} · {stage.entry.staffName} · List prices exclude VAT</span>
          </div>
          <ReviewUndo review={stage.review} pending={pending}
            cancel={() => setStage({ step: "choose" })}
            confirm={() => undo(stage.entry, stage.review.reviewToken)} />
        </>
      )}
      {stage.step === "undone" && (
        <section className="import-receipt">
          <p className="intro">{stage.name}</p>
          <div role="status" className="receipt-totals">
            <strong>{stage.restored} restored · {stage.removed} removed</strong>
            <span>Garages will see the updated catalogue on their next search.</span>
          </div>
          <button className="secondary" onClick={() => setStage({ step: "choose" })}>Back to imports</button>
        </section>
      )}
      {stage.step === "issues" && (
        <CheckIssues preview={stage.preview} cancel={cancel}
          next={() => setStage({ ...stage, step: "review" })} />
      )}
      {stage.step === "review" && (
        <Review preview={stage.preview} pending={pending} cancel={cancel}
          back={hasIssues ? () => setStage({ ...stage, step: "issues" }) : undefined}
          save={() => submit(stage.file)} />
      )}
      {stage.step === "saved" && (
        <section className="import-receipt">
          <p className="intro">{stage.name}</p>
          <div role="status" className="receipt-totals">
            <strong>Changes saved</strong>
            <span>{stage.result.added} added · {stage.result.updated} updated · {stage.result.unchanged} unchanged · {stage.result.skipped} skipped</span>
          </div>
          <SkippedParts issues={stage.issues} saved />
          <div className="receipt-actions">
            <button className="secondary" disabled={pending} onClick={() => setStage({ step: "choose" })}>Import another file</button>
            {last?.id === stage.result.importId && (
              <button className="secondary" disabled={pending} onClick={() => undo(last)}>Review and undo import</button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
