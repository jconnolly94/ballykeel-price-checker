"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ImportPreview } from "../../server/preview-import";
import type { ImportSummary } from "../../server/confirm-import";
import { importParts } from "./import-action";
import { fileProblem } from "./upload";
import { Review, SkippedParts } from "./review";

type Stage =
  | { step: "choose"; error?: string; cancelled?: boolean }
  | { step: "review"; file: File; preview: ImportPreview }
  | { step: "saved"; name: string; result: ImportSummary; issues: ImportPreview["issues"] };

export function PartsImport() {
  const [stage, setStage] = useState<Stage>({ step: "choose" });
  const [pending, startTransition] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [stage]);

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
          if (result.reason === "sign-in-required" || result.reason === "forbidden") {
            window.location.replace("/");
            return;
          }
          setStage({ step: "choose", error: result.error });
        } else if ("reviewToken" in result) {
          setStage({ step: "review", file, preview: result });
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

  return (
    <div className="parts-import" aria-busy={pending}>
      <h1 tabIndex={-1} ref={title}>
        {stage.step === "choose" ? "Import parts" : stage.step === "review" ? "Review changes" : "Catalogue updated"}
      </h1>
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
              <span className="primary" role="status">{pending ? "Checking file…" : "Choose CSV file"}</span>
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
      {stage.step === "review" && (
        <Review name={stage.file.name} preview={stage.preview} pending={pending}
          cancel={() => setStage({ step: "choose", cancelled: true })} save={() => submit(stage.file)} />
      )}
      {stage.step === "saved" && (
        <section className="import-receipt">
          <p className="intro">{stage.name}</p>
          <div role="status" className="receipt-totals">
            <strong>Changes saved</strong>
            <span>{stage.result.added} added · {stage.result.updated} updated · {stage.result.unchanged} unchanged · {stage.result.skipped} skipped</span>
          </div>
          <SkippedParts issues={stage.issues} saved />
          <button className="secondary" onClick={() => setStage({ step: "choose" })}>Import another file</button>
        </section>
      )}
    </div>
  );
}
