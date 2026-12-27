import { redirect } from "next/navigation";
import { listCatalogue } from "../../../server/catalogue";
import { getDb, requireAccount, sessionToken } from "../../../server/web-session";
import { AccountHeader } from "../../account-header";
import { PartResult, PartSearch } from "../../part-lookup";
import "./catalogue.css";

type Props = { searchParams: Promise<{ q?: string | string[]; page?: string | string[] }> };

export default async function CataloguePage({ searchParams }: Props) {
  const staff = await requireAccount("staff");
  const result = listCatalogue(getDb(), await sessionToken(), await searchParams);
  if (!result.ok) redirect("/");

  const { term, parts, page, pages, total, offset } = result;
  const count = total.toLocaleString("en-IE") + (total === 1 ? " part" : " parts");
  const pageLink = (n: number) => "/staff/catalogue?" + new URLSearchParams({ q: term, page: String(n) });

  return (
    <>
      <AccountHeader name={staff.displayName} staffPage="catalogue" />
      <main className="container workspace part-lookup catalogue">
        <p className="eyebrow">Staff · List prices ex VAT</p>
        <h1>Catalogue</h1>
        <PartSearch action="/staff/catalogue" term={term} />
        <section aria-labelledby="matches">
          <div className="search-summary">
            <h2 id="matches">
              {total === 0 ? (term ? "No matches" : "Your catalogue is empty") : (
                <>{pages > 1 && `${offset + 1}–${offset + parts.length} of `}{count}</>
              )}
              {term && ` for “${term}”`}
            </h2>
            {term && <a href="/staff/catalogue">Clear search</a>}
          </div>
          {total === 0 ? (
            <p className="search-hint">
              {term ? "Check the part number or try a shorter description." : "Use Parts import to add your first spreadsheet."}
            </p>
          ) : (
            <ul className="matches">
              {parts.map((part) => (
                <PartResult key={part.partNumber} partNumber={part.partNumber} description={part.description}
                  priceCents={part.listPriceCents} stock={part.stock} />
              ))}
            </ul>
          )}
          {pages > 1 && (
            <nav className="catalogue-pages" aria-label="Catalogue pages">
              {page > 1 ? <a href={pageLink(page - 1)}>Previous</a> : <span aria-disabled="true">Previous</span>}
              <strong>Page {page} of {pages}</strong>
              {page < pages ? <a href={pageLink(page + 1)}>Next</a> : <span aria-disabled="true">Next</span>}
            </nav>
          )}
        </section>
      </main>
    </>
  );
}
