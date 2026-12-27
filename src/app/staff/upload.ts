// Leave room for the form fields within the default Next.js request limit.
export function fileProblem(file: File) {
  if (!file.name.toLowerCase().endsWith(".csv")) return "Choose a CSV file exported from your spreadsheet.";
  if (!file.size) return "This file is empty. Choose a CSV containing parts.";
  if (file.size > 1_000_000) return "This file is too large. Choose a CSV up to 1 MB.";
}
