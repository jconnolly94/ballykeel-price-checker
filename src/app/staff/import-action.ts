"use server";

import { revalidatePath } from "next/cache";
import { reviewUndo, undoImport } from "../../server/undo-import";
import { confirmImport } from "../../server/confirm-import";
import { requireStaff } from "../../server/permissions";
import { previewImport } from "../../server/preview-import";
import { getDb, sessionToken } from "../../server/web-session";
import { fileProblem } from "./upload";

function invalidFile(error: string) {
  return { ok: false, reason: "invalid-file", error } as const;
}

export async function importParts(form: FormData) {
  const db = getDb();
  const token = await sessionToken();
  const access = requireStaff(db, token);
  if (!access.ok) return access;

  const file = form instanceof FormData && form.get("file");
  if (!(file instanceof File)) return invalidFile("Choose a CSV file.");
  const problem = fileProblem(file);
  if (problem) return invalidFile(problem);

  let csv: string;
  try {
    csv = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return invalidFile("Unable to read this file. Export your spreadsheet as a UTF-8 CSV.");
  }

  // Both operations read the original file. Never accept a list of changes from the browser.
  const review = form.get("reviewToken");
  if (review === null) return previewImport(db, token, csv, file.name);
  const result = confirmImport(db, token, csv, typeof review === "string" ? review : "", file.name);
  if (result.ok) revalidatePath("/staff");
  return result;
}

export async function undoLastImport(id: number, reviewToken?: string) {
  const db = getDb();
  const token = await sessionToken();
  const result = reviewToken === undefined
    ? reviewUndo(db, token, id)
    : undoImport(db, token, id, reviewToken);
  // Refresh the last-import panel after undo or when another save replaced it.
  if ("restored" in result || (!result.ok && result.reason === "unavailable")) revalidatePath("/staff");
  return result;
}
