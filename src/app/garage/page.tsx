import { redirect } from "next/navigation";
import { searchParts } from "../../server/search-parts";
import { getDb, requireAccount, sessionToken } from "../../server/web-session";
import { AccountHeader } from "../account-header";
import { RefreshOnReturn } from "./refresh-on-return";
import "./garage.css";

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
type Props = { searchParams: Promise<{ q?: string | string[] }> };

export default async function GaragePage({ searchParams }: Props) {
  const garage = await requireAccount("garage");
  const { q } = await searchParams;
  const term = typeof q === "string" ? q.trim() : "";
  const garageId = garage.id;

  async function refreshResults() {
    "use server";
    // Reuse the submitted term, even if the mechanic is typing a different search.
    const current = await requireAccount("garage");
    if (current.id !== garageId) redirect("/garage");
    return renderResults(term);
  }

  return (
    <>
      <AccountHeader name={garage.displayName} />
      <main className="container workspace garage">
        <p className="eyebrow">Trade account</p>
        <h1>Parts &amp; prices</h1>
        <form action="/garage" method="get" role="search">
          <label htmlFor="part-search">Search by part number or description</label>
          <div className="search-bar">
            <input id="part-search" type="search" name="q" defaultValue={term}
              placeholder="e.g. FLT-0310 or Toyota" autoComplete="off"
              autoCapitalize="none" spellCheck={false} enterKeyHint="search" />
            <button type="submit" className="primary">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
              </svg>
              Search
            </button>
          </div>
        </form>

        {!term ? (
          <p className="search-hint">Enter a few letters or digits to see your price and availability.</p>
        ) : (
          <RefreshOnReturn refreshAction={refreshResults}>
            {await renderResults(term)}
          </RefreshOnReturn>
        )}
      </main>
    </>
  );
}

async function renderResults(term: string) {
  const result = searchParts(getDb(), await sessionToken(), { q: term });
  if (!result.ok) redirect("/");

  const { parts, hasMore } = result;
  const count = parts.length;
  const heading = count === 1 ? "1 match" : count + " matches";
  return (
    <section aria-labelledby="matches">
      <div className="search-summary">
        <h2 id="matches">
          <span>{hasMore && "First "}{count ? heading : "No matches"}</span> for “{term}”
        </h2>
        <a href="/garage">Clear search</a>
      </div>
      {hasMore && <p className="search-hint">Enter more of the part number or description to narrow the results.</p>}
      {count === 0 ? (
        <p className="search-hint">Check the part number or try a shorter description.</p>
      ) : (
        <ul className="matches">
          {parts.map((part) => (
            <li key={part.partNumber}>
              <div className="part">
                <strong>{part.partNumber}</strong>
                <p>{part.description}</p>
              </div>
              <span className={part.inStock ? "available" : "unavailable"}>
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                  <circle cx="10" cy="10" r="10" fill="currentColor" />
                  <path d={part.inStock ? "m5 10 3 3 7-7" : "M5 10h10"} fill="none" stroke="white" strokeWidth="2" />
                </svg>
                {part.inStock ? "In stock" : "Out of stock"}
              </span>
              <div className="trade-price">
                <strong>{money.format(part.priceCents / 100)}</strong> ex VAT
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
