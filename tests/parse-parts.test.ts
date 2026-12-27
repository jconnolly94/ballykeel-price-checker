import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePartsCsv } from "../src/server/parse-parts";

const header = "part_number,description,list_price,stock";
const filter = "FLT-0310,Oil filter VW 1.6 TDI,9.95,140";
const wiper = "WPR-2400,Wiper blade 24 inch,14.20,0";

function parseReadable(csv: string) {
  const result = parsePartsCsv(csv);
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("parsePartsCsv", () => {
  it.each([
    "EXH-7710,Exhaust clamp 50mm,,15",
    "EXH-7710,Exhaust clamp 50mm,15",
    "EXH-7710,Exhaust clamp 50mm,5.50,15,extra",
  ])("keeps valid parts before and after a malformed entry: %s", (badPart) => {
    const { parts, issues } = parseReadable([header, filter, badPart, wiper].join("\n"));
    expect(parts.map((part) => part.partNumber)).toEqual(["FLT-0310", "WPR-2400"]);
    expect(issues).toMatchObject([{ partNumber: "EXH-7710", message: expect.any(String) }]);
  });

  it("accepts four parts from the supplied file and explains both problems", () => {
    const csv = readFileSync("examples/parts.csv", "utf8");
    const { parts, issues } = parseReadable(csv);

    expect(parts.map((part) => part.partNumber)).toEqual([
      "FLT-0310", "BAT-0075", "WPR-2400", "CLT-5531",
    ]);
    expect(parts[0]).toMatchObject({ listPriceCents: 995, stock: 140 });
    expect(parts[2]).toMatchObject({ listPriceCents: 1420, stock: 0 });
    expect(issues).toEqual([
      { partNumber: "BRK-1042", message: expect.stringMatching(/more than once/i) },
      { partNumber: "EXH-7710", message: expect.stringMatching(/missing list price/i), submittedStock: 15 },
    ]);
  });

  it("recognises repeat part numbers despite spaces, case and an invalid price", () => {
    const { parts, issues } = parseReadable(
      [header, filter, " flt-0310 ,Another filter,,50", filter].join("\n"),
    );
    expect(parts).toEqual([]);
    expect(issues).toHaveLength(1);
    expect(issues[0].partNumber).toBe("FLT-0310");
  });

  it("handles spreadsheet headings in a different order, blank lines and quoted commas", () => {
    const csv = '\uFEFFStock, LIST_PRICE,description,part_number\r\n\r\n0,0.29,"Clamp, 50mm", exh-7710 ';
    const { parts, issues } = parseReadable(csv);
    expect(issues).toEqual([]);
    expect(parts).toEqual([{
      partNumber: "EXH-7710", description: "Clamp, 50mm", listPriceCents: 29, stock: 0,
    }]);
  });

  it.each([
    ",Clamp,1,1",
    "X,  ,1,1",
    "X,Clamp,-1,1",
    "X,Clamp,1.005,1",
    "X,Clamp,12abc,1",
    "X,Clamp,90071992547409.92,1",
    "X,Clamp,1,",
    "X,Clamp,1,-1",
    "X,Clamp,1,1.5",
    "X,Clamp,1,1e2",
  ])("skips invalid part data: %s", (entry) => {
    const { parts, issues } = parseReadable([header, entry].join("\n"));
    expect(parts).toEqual([]);
    expect(issues).toHaveLength(1);
  });

  it.each([
    "",
    header,
    "part_number,description,price,stock\n" + filter,
    "part_number,description,stock,stock\n" + filter,
    [header, filter, 'X,"Unclosed description,5.00,10', wiper].join("\n"),
  ])("rejects an empty or unreadable file without returning a partial import: %s", (csv) => {
    expect(parsePartsCsv(csv)).toEqual({ ok: false, error: expect.any(String) });
  });
});
