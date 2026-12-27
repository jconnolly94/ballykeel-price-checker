import { redirect } from "next/navigation";
import { searchParts } from "../../server/search-parts";
import { getDb, requireAccount, sessionToken } from "../../server/web-session";
import { AccountHeader } from "../account-header";
import { RefreshOnReturn } from "./refresh-on-return";
import { PartSearch, PartResult } from "../part-lookup";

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
      <main className="container workspace part-lookup">
        <p className="eyebrow">Trade account</p>
        <h1>Parts &amp; prices</h1>
        <PartSearch action="/garage" term={term} />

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
            <PartResult key={part.partNumber} partNumber={part.partNumber} description={part.description}
              priceCents={part.priceCents} stock={part.inStock} />
          ))}
        </ul>
      )}
    </section>
  );
}
