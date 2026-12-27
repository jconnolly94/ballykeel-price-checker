import { CsvError, parse } from "csv-parse/sync";
import { z } from "zod";

const headings = ["part_number", "description", "list_price", "stock"];

const priceInCents = z.string()
  .min(1, "Add the missing list price.")
  .regex(/^\d+(?:\.\d{1,2})?$/, "Use a price such as 9.95, with up to two decimal places.")
  .transform((value) => {
    const [euros, cents = ""] = value.split(".");
    return Number(euros + cents.padEnd(2, "0"));
  })
  .refine(Number.isSafeInteger, "The price is too large.");

const partSchema = z.object({
  partNumber: z.string().min(1, "Add a part number."),
  description: z.string().min(1, "Add a description."),
  listPriceCents: priceInCents,
  stock: z.string()
    .regex(/^\d+$/, "Enter the stock as a whole number, zero or more.")
    .transform(Number)
    .refine(Number.isSafeInteger, "The stock quantity is too large."),
});

export type Part = z.infer<typeof partSchema>;
export type PartIssue = { partNumber: string | null; message: string; submittedStock?: number };

type ParseResult =
  | { ok: false; error: string }
  | { ok: true; parts: Part[]; issues: PartIssue[] };

export function parsePartsCsv(csv: string): ParseResult {
  let records: string[][];
  try {
    records = parse(csv, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      // Check the field count ourselves so one bad entry doesn't stop the file.
      relax_column_count: true,
    });
  } catch (error) {
    if (!(error instanceof CsvError)) throw error;
    return { ok: false, error: "Cannot read this CSV. Check the commas and quotation marks." };
  }

  const header = records.shift()?.map((field) => field.trim().toLowerCase());
  if (!header || header.length !== headings.length || !headings.every((h) => header.includes(h))) {
    return { ok: false, error: "The four column headings must be " + headings.join(", ") + "." };
  }
  if (records.length === 0) {
    return { ok: false, error: "The spreadsheet contains no parts." };
  }

  const [numberIndex, descriptionIndex, priceIndex, stockIndex] =
    headings.map((heading) => header.indexOf(heading));
  const parts: Part[] = [];
  const issues: PartIssue[] = [];

  // Group first. Even a duplicate at the end must disqualify the first occurrence.
  const groups = new Map<string, string[][]>();
  for (const fields of records) {
    const partNumber = fields[numberIndex]?.trim().toUpperCase();
    if (!partNumber) {
      const description = fields[descriptionIndex]?.trim();
      issues.push({
        partNumber: null,
        message: description ? `Add a part number for ${description}.` : "A part number and description are missing.",
      });
      continue;
    }
    const group = groups.get(partNumber);
    if (group) group.push(fields);
    else groups.set(partNumber, [fields]);
  }

  for (const [partNumber, entries] of groups) {
    if (entries.length > 1) {
      issues.push({ partNumber, message: "Listed more than once. Keep one entry with the correct details." });
      continue;
    }
    const fields = entries[0];
    if (fields.length !== headings.length) {
      issues.push({
        partNumber,
        message: "Check the part number, description, list price and stock in the spreadsheet.",
      });
      continue;
    }
    const part = partSchema.safeParse({
      partNumber,
      description: fields[descriptionIndex].trim(),
      listPriceCents: fields[priceIndex].trim(),
      stock: fields[stockIndex].trim(),
    });
    if (part.success) {
      parts.push(part.data);
    } else {
      // Only a single, correctly shaped entry can supply a reliable stock comparison.
      const stock = partSchema.shape.stock.safeParse(fields[stockIndex].trim());
      issues.push({ partNumber, message: part.error.issues[0].message, submittedStock: stock.data });
    }
  }

  return { ok: true, parts, issues };
}
